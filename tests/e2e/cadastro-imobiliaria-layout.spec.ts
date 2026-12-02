import { test, expect, type Page } from '@playwright/test';

/**
 * CADASTRO DE IMOBILIÁRIA — layout da tela pública /empresa/form.
 *
 * Desktop: card no tamanho do login, cabeçalho + ações fixos e apenas os campos
 * rolando dentro do card (a página em si não rola).
 * Tablet/celular: layout empilhado com rolagem normal da página.
 *
 * Tela pública: não depende do login do setup. Rodar isolado com
 *   npx playwright test cadastro-imobiliaria-layout --project=chromium --no-deps
 * Nenhum formulário é enviado — o teste não grava dados.
 */
test.use({ storageState: { cookies: [], origins: [] } });

const URL_CADASTRO = '/empresa/form';

/** Abre a tela e espera a animação de entrada do card terminar antes de medir. */
async function abrirCadastro(page: Page) {
    await page.goto(URL_CADASTRO);
    // Só as animações do card: o loader global da página tem animação infinita.
    await page.waitForFunction(() => document.querySelector('.client-register-page')!
        .getAnimations({ subtree: true })
        .every((a) => a.playState !== 'running'));
}

async function medir(page: Page) {
    return page.evaluate(() => {
        const rect = (selector: string) => {
            const r = document.querySelector(selector)!.getBoundingClientRect();
            return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
        };
        const fields = document.querySelector<HTMLElement>('[data-register-fields]')!;

        return {
            viewport: { width: innerWidth, height: innerHeight },
            pageScrollHeight: document.documentElement.scrollHeight,
            shell: rect('.client-register-shell'),
            aside: rect('.client-register-aside'),
            badge: rect('.client-badge'),
            header: rect('.client-register-header'),
            fields: rect('[data-register-fields]'),
            actions: rect('.client-actions'),
            companyName: rect('#company_name'),
            fieldsOverflowY: getComputedStyle(fields).overflowY,
            fieldsScrollHeight: fields.scrollHeight,
            fieldsClientHeight: fields.clientHeight,
        };
    });
}

test.describe('Cadastro de imobiliária — desktop', () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test('card compacto, sem rolagem da página e campos com rolagem própria', async ({ page }) => {
        await abrirCadastro(page);
        const m = await medir(page);

        expect(m.shell.width).toBeLessThanOrEqual(980);
        expect(m.shell.height).toBeLessThanOrEqual(640);
        expect(m.pageScrollHeight).toBeLessThanOrEqual(m.viewport.height);

        expect(m.fieldsOverflowY).toBe('auto');
        expect(m.fieldsScrollHeight).toBeGreaterThan(m.fieldsClientHeight);

        // Ações ficam abaixo da área rolável e dentro do card.
        expect(m.actions.top).toBeGreaterThanOrEqual(m.fields.bottom - 1);
        expect(m.actions.bottom).toBeLessThanOrEqual(m.shell.bottom);

        // Campos alinhados ao cabeçalho e às ações (barra de rolagem fica no respiro).
        expect(Math.abs(m.companyName.left - m.header.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.companyName.right - m.header.right)).toBeLessThanOrEqual(1);
        expect(Math.abs(m.actions.right - m.header.right)).toBeLessThanOrEqual(1);

        await expect(page.locator('.client-register-aside .tcc-auth-background-logo')).toBeVisible();
    });

    test('rolar os campos não move cabeçalho, ações nem o cartão da logo', async ({ page }) => {
        await abrirCadastro(page);
        const antes = await medir(page);

        await page.locator('[data-register-fields]').evaluate((el) => { el.scrollTop = el.scrollHeight; });
        const depois = await medir(page);

        expect(depois.header.top).toBeCloseTo(antes.header.top, 0);
        expect(depois.actions.top).toBeCloseTo(antes.actions.top, 0);
        expect(depois.aside.top).toBeCloseTo(antes.aside.top, 0);

        await expect(page.locator('#password_confirmation')).toBeInViewport();
        await expect(page.getByRole('button', { name: /cadastrar/i })).toBeInViewport();
        await expect(page.getByRole('link', { name: 'Entrar' })).toBeInViewport();
    });

    test('foco via teclado leva o campo escondido para dentro da área visível', async ({ page }) => {
        await abrirCadastro(page);

        await page.locator('#password_confirmation').focus();
        await expect(page.locator('#password_confirmation')).toBeInViewport();

        const scrollTop = await page.locator('[data-register-fields]').evaluate((el) => el.scrollTop);
        expect(scrollTop).toBeGreaterThan(0);
    });
});

test.describe('Cadastro de imobiliária — tela baixa', () => {
    test.use({ viewport: { width: 1280, height: 620 } });

    test('o card cabe na tela e os botões continuam visíveis', async ({ page }) => {
        await abrirCadastro(page);
        const m = await medir(page);

        expect(m.pageScrollHeight).toBeLessThanOrEqual(m.viewport.height);
        await expect(page.getByRole('button', { name: /cadastrar/i })).toBeInViewport();
        await expect(page.locator('.client-register-points')).toBeHidden();
    });
});

for (const viewport of [
    { nome: 'tablet', width: 820, height: 1180 },
    { nome: 'celular', width: 390, height: 844 },
]) {
    test.describe(`Cadastro de imobiliária — ${viewport.nome}`, () => {
        test.use({ viewport: { width: viewport.width, height: viewport.height } });

        test('layout empilhado com rolagem da página e aside sem cortes', async ({ page }) => {
            await abrirCadastro(page);
            const m = await medir(page);

            expect(m.fieldsOverflowY).toBe('visible');
            expect(m.aside.bottom).toBeLessThanOrEqual(m.header.top);
            expect(m.badge.top).toBeGreaterThanOrEqual(m.aside.top);
            expect(m.shell.right).toBeLessThanOrEqual(m.viewport.width);

            await page.getByRole('button', { name: /cadastrar/i }).scrollIntoViewIfNeeded();
            await expect(page.getByRole('button', { name: /cadastrar/i })).toBeInViewport();
        });
    });
}
