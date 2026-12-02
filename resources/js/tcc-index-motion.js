// Movimento da landing TCC. O HTML já traz o estado final; aqui só encenamos a chegada.
// Sem JS ou com "reduzir movimento", nada muda e a página continua estática e completa.

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const brl = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Tempo (ms) em que a etapa 3 "Compare os valores aprovados" acende, depois da última resposta.
const COMPARE_AT = 2700;

function countUp(duration, target, render) {
    const start = performance.now();
    const frame = (now) => {
        const progress = Math.min((now - start) / duration, 1);
        render(target * (1 - Math.pow(1 - progress, 3)));
        if (progress < 1) {
            requestAnimationFrame(frame);
        }
    };
    requestAnimationFrame(frame);
}

function renderMonthly(element, value) {
    const [integer, cents] = brl.format(value).split(',');
    element.innerHTML = `R$ ${integer}<small>,${cents}</small><span> / mês</span>`;
}

function onceVisible(element, threshold, callback) {
    const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            callback();
        }
    }, { threshold });
    observer.observe(element);
}

function prepareSteps(list) {
    const steps = [...list.querySelectorAll(':scope > li')];
    list.dataset.live = 'waiting';

    return (index) => {
        steps.forEach((step, position) => {
            step.classList.toggle('is-active', position <= index);
            step.classList.toggle('is-current', position === index);
        });
    };
}

function prepareQuote(sheet) {
    const rows = [...sheet.querySelectorAll('[data-quote-row]')].map((row) => {
        const value = row.querySelector('dd');
        const status = row.querySelector('dt span');
        const final = { value: value.textContent, valueClass: value.className, status: status.textContent, statusClass: status.className };

        row.dataset.state = 'querying';
        value.textContent = '—';
        value.className = '';
        status.textContent = 'Consultando…';
        status.className = 'nvs-status-querying';

        return { row, value, status, final, amount: Number(row.dataset.quoteValue || 0), at: Number(row.dataset.quoteAt || 0) };
    });

    const total = sheet.querySelector('[data-quote-total]');
    const totalLabel = total?.previousElementSibling;
    const finalLabel = totalLabel?.textContent;

    if (total) {
        total.parentElement.dataset.state = 'waiting';
        totalLabel.textContent = 'Aguardando as seguradoras';
        total.innerHTML = 'R$ —<span> / mês</span>';
    }

    sheet.dataset.live = 'waiting';

    return () => {
        sheet.dataset.live = 'running';

        rows.forEach(({ row, value, status, final, amount, at }) => {
            window.setTimeout(() => {
                row.dataset.state = 'arrived';
                status.textContent = final.status;
                status.className = final.statusClass;

                if (amount > 0) {
                    countUp(650, amount, (current) => { value.textContent = `R$ ${brl.format(current)}`; });
                } else {
                    value.textContent = final.value;
                    value.className = final.valueClass;
                }
            }, at);
        });

        if (total) {
            window.setTimeout(() => {
                total.parentElement.dataset.state = 'ready';
                totalLabel.textContent = finalLabel;
                countUp(800, Number(total.dataset.quoteTotal), (current) => renderMonthly(total, current));
            }, COMPARE_AT);
        }
    };
}

// Etapas de "Como funciona" e o painel de exemplo contam a mesma história:
// 01 dados → 02 consulta (linhas "Consultando…") → 03 comparação (menor parcela).
function initLiveQuote() {
    const list = document.querySelector('[data-live-steps]');
    const preview = document.querySelector('[data-live-preview]');
    const sheet = document.querySelector('[data-live-quote]');

    if (!list || !preview || !('IntersectionObserver' in window)) {
        return;
    }

    const activateStep = prepareSteps(list);
    const startQuote = sheet ? prepareQuote(sheet) : null;
    const stepTimes = sheet ? [0, 500, COMPARE_AT] : [0, 700, 1400];
    const runSteps = () => {
        list.dataset.live = 'running';
        stepTimes.forEach((time, index) => window.setTimeout(() => activateStep(index), time));
    };

    // Lado a lado (desktop), um único gatilho mantém passos e painel sincronizados.
    // Empilhados (mobile), cada um começa quando o visitante chega até ele.
    if (window.matchMedia('(min-width: 900px)').matches) {
        onceVisible(preview, 0.45, () => {
            runSteps();
            startQuote?.();
        });
        return;
    }

    onceVisible(list, 0.4, runSteps);
    if (startQuote) {
        onceVisible(preview, 0.45, startQuote);
    }
}

// A maquete inclina levemente seguindo o cursor (só com mouse; nunca no toque).
function initModelTilt() {
    const hero = document.querySelector('.nvs-hero');
    const stage = document.querySelector('.nvs-stage');

    if (!hero || !stage || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        return;
    }

    let pointerX = 0;
    let pointerY = 0;
    let frame = 0;
    const clamp = (value) => Math.max(-1, Math.min(1, value));
    const apply = () => {
        frame = 0;
        stage.style.setProperty('--tilt-x', pointerX.toFixed(3));
        stage.style.setProperty('--tilt-y', pointerY.toFixed(3));
    };
    const schedule = () => {
        if (!frame) {
            frame = requestAnimationFrame(apply);
        }
    };

    hero.addEventListener('pointermove', (event) => {
        const box = stage.getBoundingClientRect();
        pointerX = clamp((event.clientX - (box.left + box.width / 2)) / (box.width / 2));
        pointerY = clamp((event.clientY - (box.top + box.height / 2)) / (box.height / 2));
        schedule();
    });

    hero.addEventListener('pointerleave', () => {
        pointerX = 0;
        pointerY = 0;
        schedule();
    });
}

export function initLandingMotion() {
    if (prefersReducedMotion()) {
        return;
    }

    initLiveQuote();
    initModelTilt();
}
