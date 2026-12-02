<section class="ia-batch mb-4" aria-labelledby="batch-title" data-analysis-component="batch" data-batch-final="{{ ($result['is_final'] ?? false) ? 'true' : 'false' }}">
    <h2 id="batch-title" class="h5">Andamento do pacote</h2>
    @if ($awaitingBatch)
        <div class="alert alert-info" role="status">Aguardando a criação do pacote de análises deste lead.</div>
    @else
        <div class="card">
            <div class="card-body">
                <div class="d-flex flex-wrap justify-content-between gap-2 mb-3">
                    <span>Pacote #{{ $batchData['id'] }} · {{ $statusLabels[$batchData['status']] ?? $batchData['status'] }}</span>
                    <strong>{{ $progress['finished'] }} de {{ $progress['total'] }} análises finalizadas ({{ $progress['percent'] }}%)</strong>
                </div>
                <div class="progress" role="progressbar" aria-labelledby="batch-title" aria-valuenow="{{ $progress['percent'] }}" aria-valuemin="0" aria-valuemax="100">
                    <div class="progress-bar" style="width: {{ $progress['percent'] }}%"></div>
                </div>
                @if ($nvs)
                    <dl class="ia-ledger">
                        @foreach (['approved' => 'Aprovadas', 'rejected' => 'Recusadas', 'failed' => 'Com falha', 'pending' => 'Em aberto'] as $state => $label)
                            <div data-progress-metric="{{ $state }}">
                                <dt>{{ $label }}</dt>
                                <dd>{{ $progress[$state] }}</dd>
                            </div>
                        @endforeach
                    </dl>
                @else
                <div class="d-flex flex-wrap gap-2 mb-3">
                    <span class="badge text-bg-success">{{ $progress['approved'] }} aprovadas</span>
                    <span class="badge text-bg-danger">{{ $progress['rejected'] }} recusadas</span>
                    <span class="badge text-bg-warning">{{ $progress['failed'] }} com falha</span>
                    <span class="badge text-bg-secondary">{{ $progress['pending'] }} aguardando finalização</span>
                </div>
                @endif
                <p class="mb-2"><strong>Resultado consolidado:</strong>
                    <span class="ia-result" data-result="{{ $result['is_final'] ? $result['status'] : 'pending' }}">{{ $result['is_final'] ? (['approved' => 'Aprovado', 'rejected' => 'Recusado', 'failed' => 'Falha na análise'][$result['status']] ?? 'Indisponível') : 'Aguardando conclusão' }}</span>
                </p>
                <p class="small text-body-secondary mb-0">
                    Início: {{ $formatDate($batchData['started_at']) }} ·
                    Conclusão: {{ $batchData['finished_at'] ? $formatDate($batchData['finished_at']) : 'Ainda não concluído' }} ·
                    Última atualização: {{ $formatDate($batchData['updated_at']) }}
                </p>
            </div>
        </div>

        @if ($result['approval_notice'] ?? null)
            @php
                $noticeRecipients = $result['approval_notice']['recipients'];
                $lastRecipient = array_pop($noticeRecipients);
            @endphp
            <div class="alert alert-success ia-approval-notice d-flex align-items-start gap-3 mt-3 mb-0" role="status" data-approval-notice>
                <svg class="ia-approval-notice__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 12.5V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h8"/>
                    <path d="m21 7-9 6-9-6"/>
                    <path d="m16 19 2 2 4-4"/>
                </svg>
                <div>
                    <p class="ia-approval-notice__title mb-1">Orçamento enviado por e-mail</p>
                    <p class="mb-0">
                        @if ($lastRecipient)
                            Enviamos o PDF com o orçamento aprovado para
                            @foreach ($noticeRecipients as $recipient)
                                <strong>{{ $recipient }}</strong>{{ $loop->last ? '' : ',' }}
                            @endforeach
                            @if ($noticeRecipients !== []) e @endif
                            <strong>{{ $lastRecipient }}</strong>.
                        @else
                            Enviamos o PDF com o orçamento aprovado por e-mail.
                        @endif
                        Use-o para acompanhar a contratação do seguro.
                    </p>
                </div>
            </div>
        @endif
    @endif
</section>
