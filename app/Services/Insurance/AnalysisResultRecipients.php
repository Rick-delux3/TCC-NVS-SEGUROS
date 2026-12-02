<?php

namespace App\Services\Insurance;

use App\Models\Lead;

class AnalysisResultRecipients
{
    /**
     * Destinatários do e-mail de resultado do pacote.
     *
     * Aprovação de lead criado por imobiliária cadastrada vai para o e-mail do setor
     * Comercial; sem ele, para o e-mail principal da conta. Nos demais resultados a
     * imobiliária cadastrada recebe no principal e em todos os setores.
     *
     * @return array{to: list<string>, cc: list<string>}
     */
    public function resolve(Lead $lead, ?string $result = null): array
    {
        $lead->loadMissing(['company.setores', 'imobiliariaInformada', 'locador']);

        $emails = match ($lead->tipo_solicitante) {
            'imobiliaria_cadastrada' => $result === 'approved'
                ? $this->approvedCompanyEmails($lead)
                : array_merge(
                    [$lead->company?->email],
                    $lead->company?->setores->pluck('email')->all() ?? [],
                ),
            'imobiliaria_nao_cadastrada' => [$lead->imobiliariaInformada?->responsavel_preenchimento],
            'locador' => [$lead->locador?->email],
            'locatario' => [$lead->email],
            default => [],
        };

        return [
            'to' => $this->normalize($emails),
            'cc' => [],
        ];
    }

    /** @return list<string> */
    private function approvedCompanyEmails(Lead $lead): array
    {
        $commercial = $this->normalize([
            $lead->company?->setores->firstWhere('key', 'comercial')?->email,
        ]);

        return $commercial !== [] ? $commercial : $this->normalize([$lead->company?->email]);
    }

    /**
     * @param  array<int, mixed>  $emails
     * @return list<string>
     */
    private function normalize(array $emails): array
    {
        return collect($emails)
            ->filter(fn ($email) => is_string($email))
            ->map(fn (string $email): string => mb_strtolower(trim($email)))
            ->filter(fn (string $email): bool => filter_var($email, FILTER_VALIDATE_EMAIL) !== false)
            ->unique()->values()->all();
    }
}
