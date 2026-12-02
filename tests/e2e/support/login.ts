import { expect, type Page } from '@playwright/test';
import { PASSWORD } from './users';

/**
 * Preenche e envia o formulário de login de CEO (CPF) ou integrante (e-mail).
 *
 * O sistema limita o envio de credenciais a 5 por minuto por IP (throttle
 * `broker-access`). Se o limite for atingido (HTTP 429), espera 1 minuto e
 * tenta de novo, uma única vez. Quem chama deve ter timeout de ~2 minutos.
 */
export async function preencherLogin(page: Page, tipo: 'ceo' | 'integrante', login: string, senha = PASSWORD) {
    for (let tentativa = 1; tentativa <= 2; tentativa++) {
        if (tipo === 'ceo') {
            await page.goto('/ceo/admin/login/form');
            await page.locator('#cpf').fill(login);
        } else {
            await page.goto('/admin/login/form');
            await page.locator('#email').fill(login);
        }
        await page.locator('#password').fill(senha);

        const [resposta] = await Promise.all([
            page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/login')),
            page.locator('button[type="submit"]').click(),
        ]);
        await page.waitForLoadState();

        if (resposta.status() !== 429) {
            return;
        }

        if (tentativa === 1) {
            console.log('Limite de login do sistema atingido (429). Aguardando 61s para tentar de novo...');
            await page.waitForTimeout(61_000);
        }
    }

    expect(false, 'Login bloqueado pelo rate limit mesmo após esperar 1 minuto.').toBe(true);
}
