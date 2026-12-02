import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { apiDe, csrfDaPagina, definirPermissoes, idDoIntegrante } from './support/equipe';
import { COBAIA, P, TODAS_AS_PERMISSOES, authFile, rotas } from './support/users';

/**
 * SISTEMA DE PERMISSÕES — visão geral do painel administrativo.
 *
 * Estratégia: um integrante "cobaia" fica logado o tempo todo. Antes de cada
 * cenário o CEO troca as permissões dele (mesma rota da tela de Equipe) e o
 * teste confere, NA MESMA SESSÃO e sem novo login, o que ele consegue fazer:
 *
 *   1. Matriz: cada conjunto de permissões libera exatamente o que deve.
 *      Cada acesso é verificado em 2 camadas: o menu (front) e o servidor (HTTP 200/403).
 *   2. Mudança em tempo real: conceder e revogar sem novo login.
 *   3. Dependências: o front desabilita e o back recusa, mesmo burlando o front.
 *   4. Escalada de privilégio: integrante não consegue virar "CEO" nem se autopromover.
 *   5. Desativação: o integrante desativado perde a sessão na hora.
 *   6. Isolamento: sessão de corretor não abre o painel da imobiliária, e visitante não abre nada.
 *
 * Ações que ALTERARIAM dados (editar/remover) só são disparadas quando o
 * esperado é 403, ou seja, quando o servidor recusa antes de tocar no banco.
 */
test.describe.configure({ mode: 'serial' });

let ceoApi: APIRequestContext;
let cobaiaId: number;
let urlImobiliaria: string; // uma imobiliária existente (para PATCH/DELETE negados)

test.beforeAll(async () => {
    ceoApi = await apiDe('ceo');
    cobaiaId = await idDoIntegrante(ceoApi, COBAIA.email);

    const htmlImobiliarias = await (await ceoApi.get(rotas.imobiliarias)).text();
    urlImobiliaria = new URL(
        htmlImobiliarias.match(/data-company-delete-url="([^"]+)"/)?.[1] ?? `${rotas.imobiliarias}/1`,
        'http://x',
    ).pathname;
});

test.afterAll(async () => {
    // Deixa a cobaia como o seeder criou: ativa e sem permissões.
    await definirPermissoes(ceoApi, cobaiaId, [], { ativo: true });
    await ceoApi.dispose();
});

/* ------------------------------------------------------------------ */
/* Acessos verificados em cada cenário                                  */
/* ------------------------------------------------------------------ */

type Resultado = 'permitido' | 'negado' | 'login';

/**
 * Abre a URL no navegador (a tela aparece no timeline / ao vivo):
 * 403 = negado; caiu numa tela de login = login; 200 = permitido.
 */
async function acessar(page: Page, url: string): Promise<Resultado> {
    const r = await page.goto(url);
    if (r?.status() === 403) return 'negado';
    if (/login/i.test(new URL(page.url()).pathname)) return 'login';
    expect(r?.status(), `Status inesperado em ${url}`).toBe(200);
    return 'permitido';
}

const TELAS = {
    painel: { nome: 'Abrir o painel', url: rotas.dashboardAdmin },
    leads: { nome: 'Lista de leads', url: rotas.leads },
    analises: { nome: 'Análises do lead', url: rotas.analisesDoLead() },
    imobiliarias: { nome: 'Lista de imobiliárias', url: rotas.imobiliarias },
    cadastrarImobiliaria: { nome: 'Tela "Cadastrar imobiliária"', url: rotas.cadastrarImobiliaria },
    equipe: { nome: 'Gerenciar equipe (exclusivo do CEO)', url: rotas.equipe },
} as const;
type Tela = keyof typeof TELAS;

/**
 * Ações que mudam dados: só são executadas quando o esperado é 403.
 * (As rotas com throttle — editar/remover imobiliária e vincular lead — ficam
 * num teste próprio: o throttle roda antes da permissão e daria 429 se
 * fossem repetidas em todos os cenários.)
 */
const ACOES = [
    { nome: 'Editar dados do lead', permissao: P.editarLeads, metodo: 'POST', url: () => rotas.editarLead() },
    { nome: 'Alterar tag do lead', permissao: P.gerenciarTags, metodo: 'PATCH', url: () => rotas.tagDoLead() },
] as const;

/** Itens do menu lateral / atalhos que só aparecem com a permissão. */
const MENU = {
    leads: (page: Page) => page.locator(`.dashboard-sidebar-nav a[href$="${rotas.leads}"]`),
    imobiliarias: (page: Page) => page.locator(`.dashboard-sidebar-nav a[href*="${rotas.imobiliarias}"]`),
    equipe: (page: Page) => page.locator(`.dashboard-sidebar-nav a[href*="${rotas.equipe}"]`),
    analises: (page: Page) => page.locator('a.btn', { hasText: 'Visualizar análises' }),
} as const;

async function enviarAcao(page: Page, metodo: string, url: string): Promise<number> {
    const token = await csrfDaPagina(page);
    const r = await page.request.fetch(url, {
        method: metodo,
        headers: { 'X-CSRF-TOKEN': token, Accept: 'application/json' },
        maxRedirects: 0,
    });
    return r.status();
}

/* ------------------------------------------------------------------ */
/* 1. Matriz de permissões                                              */
/* ------------------------------------------------------------------ */

const CENARIOS: { nome: string; permissoes: readonly string[]; liberado: Tela[] }[] = [
    { nome: 'Sem nenhuma permissão', permissoes: [], liberado: ['painel'] },
    { nome: 'Só "Visualizar leads"', permissoes: [P.verLeads], liberado: ['painel', 'leads'] },
    { nome: 'Só "Visualizar análises"', permissoes: [P.verAnalises], liberado: ['painel', 'analises'] },
    { nome: 'Só "Visualizar imobiliárias"', permissoes: [P.verImobiliarias], liberado: ['painel', 'imobiliarias'] },
    {
        nome: '"Visualizar" + "Cadastrar" imobiliárias',
        permissoes: [P.verImobiliarias, P.cadastrarImobiliarias],
        liberado: ['painel', 'imobiliarias', 'cadastrarImobiliaria'],
    },
    {
        nome: 'TODAS as permissões de integrante',
        permissoes: TODAS_AS_PERMISSOES,
        liberado: ['painel', 'leads', 'analises', 'imobiliarias', 'cadastrarImobiliaria'], // equipe continua só do CEO
    },
];

test.describe('1. Matriz: cada permissão libera exatamente o que deve', () => {
    test.use({ storageState: authFile('cobaia') });

    for (const cenario of CENARIOS) {
        test(`Integrante com: ${cenario.nome}`, async ({ page }) => {
            await test.step(`CEO define as permissões: [${cenario.permissoes.join(', ') || 'nenhuma'}]`, async () => {
                const { salvou } = await definirPermissoes(ceoApi, cobaiaId, cenario.permissoes);
                expect(salvou).toBe(true);
            });

            await test.step('Menu: mostra só o que ele pode acessar', async () => {
                await page.goto(rotas.dashboardAdmin);
                const tem = (p: string) => cenario.permissoes.includes(p);
                await expect(MENU.leads(page)).toHaveCount(tem(P.verLeads) ? 1 : 0);
                await expect(MENU.imobiliarias(page)).toHaveCount(tem(P.verImobiliarias) ? 1 : 0);
                await expect(MENU.analises(page)).toHaveCount(tem(P.verAnalises) ? 1 : 0);
                await expect(MENU.equipe(page)).toHaveCount(0);
            });

            for (const [chave, tela] of Object.entries(TELAS) as [Tela, (typeof TELAS)[Tela]][]) {
                const esperado: Resultado = cenario.liberado.includes(chave) ? 'permitido' : 'negado';
                await test.step(`Servidor: ${tela.nome} → ${esperado}`, async () => {
                    expect(await acessar(page, tela.url)).toBe(esperado);
                });
            }

            for (const acao of ACOES) {
                if (cenario.permissoes.includes(acao.permissao)) {
                    test.info().annotations.push({ type: 'pulado', description: `${acao.nome}: permitido (não executado para não alterar dados)` });
                    continue;
                }
                await test.step(`Servidor: ${acao.nome} (${acao.metodo}) → 403`, async () => {
                    expect(await enviarAcao(page, acao.metodo, acao.url())).toBe(403);
                });
            }
        });
    }

    test('Imobiliárias: só "Visualizar" não mostra nem executa cadastrar/editar/remover', async ({ page }) => {
        await definirPermissoes(ceoApi, cobaiaId, [P.verImobiliarias, P.verLeads]);
        await page.goto(rotas.imobiliarias);

        await expect(page.locator(`a[href$="${rotas.cadastrarImobiliaria}"]`)).toHaveCount(0);
        await expect(page.locator('[data-company-edit]')).toHaveCount(0);
        await expect(page.locator('[data-company-delete]')).toHaveCount(0);

        await test.step('Servidor: Editar imobiliária (PATCH) → 403', async () => {
            expect(await enviarAcao(page, 'PATCH', urlImobiliaria)).toBe(403);
        });
        await test.step('Servidor: Remover imobiliária (DELETE) → 403', async () => {
            expect(await enviarAcao(page, 'DELETE', urlImobiliaria)).toBe(403);
        });
        await test.step('Servidor: Vincular lead a imobiliária (POST) → 403', async () => {
            expect(await enviarAcao(page, 'POST', rotas.vincularLead())).toBe(403);
        });
    });

    test('Imobiliárias: com todas as permissões do grupo, os botões aparecem', async ({ page }) => {
        await definirPermissoes(ceoApi, cobaiaId, [
            P.verImobiliarias, P.cadastrarImobiliarias, P.editarImobiliarias, P.removerImobiliarias,
        ]);
        await page.goto(rotas.imobiliarias);

        await expect(page.locator(`a[href$="${rotas.cadastrarImobiliaria}"]`).first()).toBeVisible();
        await expect(page.locator('[data-company-edit]').first()).toBeAttached();
        await expect(page.locator('[data-company-delete]').first()).toBeAttached();
        // Os botões não são clicados: o teste não altera nem apaga dados reais.
    });
});

/* ------------------------------------------------------------------ */
/* 2. Mudança em tempo real                                             */
/* ------------------------------------------------------------------ */

test.describe('2. Conceder e revogar vale na hora, sem novo login', () => {
    test.use({ storageState: authFile('cobaia') });

    test('CEO concede e revoga "Visualizar imobiliárias" e o acesso muda na mesma sessão', async ({ page }) => {
        await definirPermissoes(ceoApi, cobaiaId, []);
        expect((await page.goto(rotas.imobiliarias))?.status()).toBe(403);

        await test.step('CEO concede a permissão', async () => {
            await definirPermissoes(ceoApi, cobaiaId, [P.verImobiliarias]);
        });
        const resposta = await page.reload();
        expect(resposta?.status()).toBe(200);
        await expect(MENU.imobiliarias(page)).toHaveCount(1);

        await test.step('CEO revoga a permissão', async () => {
            await definirPermissoes(ceoApi, cobaiaId, []);
        });
        expect((await page.reload())?.status()).toBe(403);
    });
});

/* ------------------------------------------------------------------ */
/* 3. Dependências entre permissões                                     */
/* ------------------------------------------------------------------ */

test.describe('3. Dependências entre permissões', () => {
    test.use({ storageState: authFile('ceo') });

    test('Front: ao desmarcar "Visualizar", as permissões que dependem dela são desmarcadas e bloqueadas', async ({ page }) => {
        await definirPermissoes(ceoApi, cobaiaId, [P.verImobiliarias, P.cadastrarImobiliarias, P.verAnalises, P.criarAnalises]);
        await page.goto(rotas.editarIntegrante(cobaiaId));

        const checkbox = (chave: string) => page.locator(`input[name="permissions[]"][value="${chave}"]`);
        // O checkbox real fica escondido sob um card estilizado: clicamos no card, como o usuário.
        const clicarNoCard = async (chave: string) => {
            const id = await checkbox(chave).getAttribute('id');
            await page.locator(`label[for="${id}"]`).click();
        };

        await expect(checkbox(P.cadastrarImobiliarias)).toBeChecked();
        await expect(checkbox(P.cadastrarImobiliarias)).toBeEnabled();

        await clicarNoCard(P.verImobiliarias); // desmarca
        await expect(checkbox(P.cadastrarImobiliarias)).not.toBeChecked();
        await expect(checkbox(P.cadastrarImobiliarias)).toBeDisabled();
        await expect(checkbox(P.editarImobiliarias)).toBeDisabled();
        await expect(checkbox(P.removerImobiliarias)).toBeDisabled();

        await clicarNoCard(P.verAnalises); // desmarca
        await expect(checkbox(P.criarAnalises)).not.toBeChecked();
        await expect(checkbox(P.criarAnalises)).toBeDisabled();

        await clicarNoCard(P.verImobiliarias); // marca de novo
        await expect(checkbox(P.cadastrarImobiliarias)).toBeEnabled();
        // Não salva: o objetivo aqui é só o comportamento da tela.
    });

    test('Back: mesmo burlando o front, o servidor recusa "Cadastrar" sem "Visualizar"', async ({ page }) => {
        await definirPermissoes(ceoApi, cobaiaId, []);

        // Envia direto para o servidor o que a tela não deixaria enviar.
        const { salvou, location } = await definirPermissoes(ceoApi, cobaiaId, [P.cadastrarImobiliarias]);
        expect(salvou).toBe(false);

        // A mensagem de erro aparece na tela de edição (sessão do CEO compartilhada com o page).
        await page.goto(location);
        await expect(page.getByText(/selecione também/i).first()).toBeVisible();

        // E nada foi gravado: a cobaia continua sem acesso.
        const cobaia = await apiDe('cobaia');
        const r = await cobaia.get(rotas.cadastrarImobiliaria, { maxRedirects: 0 });
        expect(r.status()).toBe(403);
        await cobaia.dispose();
    });
});

/* ------------------------------------------------------------------ */
/* 4. Escalada de privilégio                                            */
/* ------------------------------------------------------------------ */

test.describe('4. Integrante não consegue escalar privilégio', () => {
    test.use({ storageState: authFile('cobaia') });

    test('mesmo com TODAS as permissões, não acessa a Equipe nem se autopromove', async ({ page }) => {
        await definirPermissoes(ceoApi, cobaiaId, TODAS_AS_PERMISSOES);

        expect((await page.goto(rotas.equipe))?.status()).toBe(403);
        expect((await page.goto(rotas.editarIntegrante(cobaiaId)))?.status()).toBe(403);

        // Tenta salvar as próprias permissões pela rota do CEO.
        const token = await csrfDaPagina(page);
        const r = await page.request.post(rotas.atualizarIntegrante(cobaiaId), {
            headers: { 'X-CSRF-TOKEN': token, Accept: 'application/json' },
            form: { _method: 'PUT', nome: 'Hacker', email: COBAIA.email, active: '1' },
            maxRedirects: 0,
        });
        expect(r.status()).toBe(403);
    });
});

/* ------------------------------------------------------------------ */
/* 5. Isolamento entre áreas                                            */
/* ------------------------------------------------------------------ */

test.describe('5. Isolamento entre as áreas do sistema', () => {
    test.describe('Sessão de corretor', () => {
        test.use({ storageState: authFile('cobaia') });

        test('não abre o painel da imobiliária (outro guard de login)', async ({ page }) => {
            await page.goto(rotas.dashboardImobiliaria);
            await expect(page).not.toHaveURL(new RegExp(`${rotas.dashboardImobiliaria}$`));
            await expect(page).toHaveURL(/login/i);
        });
    });

    test.describe('Visitante sem login', () => {
        test.use({ storageState: { cookies: [], origins: [] } });

        for (const [nome, url] of Object.entries({
            'Painel admin': rotas.dashboardAdmin,
            Equipe: rotas.equipe,
            Imobiliárias: rotas.imobiliarias,
            'Análises do lead': rotas.analisesDoLead(),
            'Painel da imobiliária': rotas.dashboardImobiliaria,
        })) {
            test(`é mandado para o login ao abrir: ${nome}`, async ({ page }) => {
                expect(await acessar(page, url)).toBe('login');
            });
        }
    });
});

/* ------------------------------------------------------------------ */
/* 6. Desativação (por último: derruba a sessão da cobaia)              */
/* ------------------------------------------------------------------ */

test.describe('6. Desativar um integrante corta o acesso na hora', () => {
    test.use({ storageState: authFile('cobaia') });

    test('integrante logado é expulso no próximo clique após o CEO desativá-lo', async ({ page }) => {
        await definirPermissoes(ceoApi, cobaiaId, TODAS_AS_PERMISSOES);
        expect((await page.goto(rotas.imobiliarias))?.status()).toBe(200);

        await test.step('CEO desativa o integrante', async () => {
            await definirPermissoes(ceoApi, cobaiaId, TODAS_AS_PERMISSOES, { ativo: false });
        });

        await page.reload();
        await expect(page).toHaveURL(/login/i);

        // Mesmo reativado, a sessão antiga foi encerrada: precisa logar de novo.
        await definirPermissoes(ceoApi, cobaiaId, [], { ativo: true });
        await page.goto(rotas.dashboardAdmin);
        await expect(page).toHaveURL(/login/i);
    });
});
