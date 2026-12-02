<?php

use App\Jobs\RunInsuranceQuoteJob;
use App\Models\InsuranceAnalysis;
use App\Models\InsuranceAnalysisBatch;
use App\Models\InsuranceQuote;
use App\Models\Lead;
use App\Services\Insurance\InsuranceProviderResultWriter;
use App\Services\Insurance\InsuranceQuoteCoordinator;
use App\Services\Insurance\PottencialService;
use App\Services\Insurance\TooService;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;

beforeEach(function (): void {
    config(['features.insurance_analysis.enabled' => true, 'services.pottencial.enabled' => true, 'services.too.enabled' => true, 'queue.default' => 'database']);
    Queue::fake();
    Http::preventStrayRequests();
});

function failureDiagnosticsQuote(string $provider): InsuranceQuote
{
    $lead = Lead::query()->create([
        'nome' => 'Pretendente diagnóstico', 'cpf' => '52998224725', 'email' => 'diagnostics@example.test',
        'data_nascimento' => '1990-05-01', 'tipo_locacao' => 'residencial', 'tipo_solicitante' => 'locatario',
    ]);
    $lead->despesas()->create(['valor_aluguel' => 300]);
    $batch = InsuranceAnalysisBatch::query()->create(['lead_id' => $lead->id, 'status' => 'processing', 'total_providers' => 1]);
    $analysis = InsuranceAnalysis::query()->create([
        'insurance_analysis_batch_id' => $batch->id, 'lead_id' => $lead->id, 'provider' => $provider,
        'status' => 'pending', 'rent_amount' => 300, 'product' => 'fianca_locaticia_residencial',
    ]);
    $analysis->events()->create(['event_type' => 'analysis_started', 'payload' => ['attempt_id' => 'round-one']]);
    app(InsuranceQuoteCoordinator::class)->prepare($analysis, 'round-one', false);

    return InsuranceQuote::query()->firstOrFail();
}

it('persists the HTTP status and plain body instead of an empty array for non JSON failures', function (): void {
    $quote = failureDiagnosticsQuote('pottencial');

    (new InsuranceProviderResultWriter('round-one'))->apply($quote, [
        'success' => false, 'http_status' => 502, 'endpoint' => '/quotes', 'url' => 'https://example.test/quotes',
        'response' => [], 'raw_body' => "error code: 502\n", 'headers' => [],
    ]);

    expect($quote->fresh()->error_message)->toBe('HTTP 502: error code: 502')
        ->and($quote->events()->latest('id')->first()->message)->toBe('Falha HTTP ao chamar pottencial. Status: 502');
});

it('strips HTML bodies and reports missing HTTP responses explicitly', function (?int $status, ?string $body, string $expected): void {
    $quote = failureDiagnosticsQuote('pottencial');

    (new InsuranceProviderResultWriter('round-one'))->apply($quote, [
        'success' => false, 'http_status' => $status, 'response' => [], 'raw_body' => $body, 'headers' => [],
    ]);

    expect($quote->fresh()->error_message)->toBe($expected);
})->with([
    'html gateway page' => [504, "<html>\r\n<head><title>504 Gateway Time-out</title></head>\r\n<body><h1>504 Gateway Time-out</h1></body></html>", 'HTTP 504: 504 Gateway Time-out 504 Gateway Time-out'],
    'empty body' => [500, '', 'HTTP 500 sem corpo de resposta.'],
    'no response' => [null, null, 'Sem resposta HTTP.'],
]);

it('labels transport timeouts in the failure event instead of leaving the status blank', function (): void {
    $quote = failureDiagnosticsQuote('pottencial');
    $error = 'cURL error 28: Operation timed out after 60011 milliseconds with 0 bytes received';

    (new InsuranceProviderResultWriter('round-one'))->apply($quote, [
        'success' => false, 'http_status' => null, 'response' => ['message' => $error], 'raw_body' => null, 'error' => $error,
    ]);

    expect($quote->fresh()->error_message)->toBe($error)
        ->and($quote->events()->latest('id')->first()->message)->toBe('Falha HTTP ao chamar pottencial. Status: timeout');
});

it('logs the exception context when the Pottencial request fails in transport', function (): void {
    config(['services.pottencial.base_url' => 'https://pottencial.example.test', 'services.pottencial.client_id' => 'client', 'services.pottencial.client_secret' => 'secret']);
    Cache::put('pottencial_access_token', 'cached-token', now()->addMinutes(5));
    Http::fake(fn () => throw new ConnectionException('cURL error 28: Operation timed out after 60011 milliseconds with 0 bytes received'));
    Log::spy();

    $result = app(PottencialService::class)->createRentalGuaranteeQuote(['participants' => []]);

    expect($result['success'])->toBeFalse()->and($result['http_status'])->toBeNull();
    Log::shouldHaveReceived('error')->withArgs(fn (string $message, array $context): bool => $message === 'Falha inesperada ao chamar API da Pottencial'
        && $context['exception'] === ConnectionException::class
        && $context['timeout'] === true
        && str_contains($context['message'], 'cURL error 28')
        && filled($context['endpoint'])
        && ! str_contains(json_encode($context), 'cached-token'))->once();
});

it('reports a Too authentication outage instead of a ficha registration error', function (int $status, string $expected): void {
    $quote = failureDiagnosticsQuote('too');
    $builder = $this->mock(\App\Services\Insurance\Payloads\TooRentalGuaranteePayloadBuilder::class);
    $builder->shouldReceive('buildFichaPayload')->once()->andReturn([]);
    $service = $this->mock(TooService::class);
    $service->shouldReceive('registerProposalFicha')->once()->andReturn([
        'success' => false, 'http_status' => $status, 'endpoint' => '/authentication', 'response' => [],
        'raw_body' => '<html>Gateway</html>', 'operation' => 'authentication',
    ]);
    $service->shouldNotReceive('submitCreditAnalysis');

    app()->call([new RunInsuranceQuoteJob($quote->id, 'round-one'), 'handle']);

    expect($quote->fresh()->status)->toBe('failed')
        ->and($quote->fresh()->error_message)->toBe($expected)
        ->and($quote->fresh()->response_payload['too_last_error']['response']['step'])->toBe('register_ficha');
    Http::assertNothingSent();
})->with([
    'gateway timeout' => [504, 'Não foi possível autenticar na Too: servidor da companhia indisponível (HTTP 504).'],
    'invalid credentials' => [401, 'Não foi possível autenticar na Too (HTTP 401). Verifique as credenciais da integração.'],
]);

it('keeps the ficha registration message when Too authentication succeeded', function (): void {
    $quote = failureDiagnosticsQuote('too');
    $builder = $this->mock(\App\Services\Insurance\Payloads\TooRentalGuaranteePayloadBuilder::class);
    $builder->shouldReceive('buildFichaPayload')->once()->andReturn([]);
    $service = $this->mock(TooService::class);
    $service->shouldReceive('registerProposalFicha')->once()->andReturn([
        'success' => false, 'http_status' => 422, 'endpoint' => '/ficha', 'response' => ['message' => 'Campo inválido'],
    ]);

    app()->call([new RunInsuranceQuoteJob($quote->id, 'round-one'), 'handle']);

    expect($quote->fresh()->error_message)->toBe('Erro ao registrar ficha/proposta na Too.');
});
