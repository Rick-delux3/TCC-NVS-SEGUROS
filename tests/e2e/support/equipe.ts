import { expect, request, type APIRequestContext, type Page } from '@playwright/test';
import { BASE_URL, COBAIA, authFile, rotas, type Perfil } from './users';

/** Contexto HTTP "de bastidor" logado com um perfil (usa a sessão salva no setup). */
export function apiDe(perfil: Perfil): Promise<APIRequestContext> {
    return request.newContext({ baseURL: BASE_URL, storageState: authFile(perfil) });
}

/** Lê o token CSRF do <meta name="csrf-token"> de uma página admin. */
export async function csrfDaApi(api: APIRequestContext): Promise<string> {
    const html = await (await api.get(rotas.dashboardAdmin)).text();
    const token = html.match(/<meta name="csrf-token" content="([^"]+)"/)?.[1];
    expect(token, 'Token CSRF não encontrado: a sessão salva expirou? Rode de novo.').toBeTruthy();
    return token!;
}

export async function csrfDaPagina(page: Page): Promise<string> {
    if (!new URL(page.url()).pathname.startsWith(rotas.dashboardAdmin)) {
        await page.goto(rotas.dashboardAdmin);
    }
    const token = await page.locator('meta[name="csrf-token"]').getAttribute('content');
    expect(token).toBeTruthy();
    return token!;
}

/** Descobre o id de um integrante pela tela de Equipe do CEO (link /equipe/{id}/editar mais próximo do e-mail). */
export async function idDoIntegrante(ceo: APIRequestContext, email: string): Promise<number> {
    const html = await (await ceo.get(rotas.equipe)).text();
    const posicaoEmail = html.indexOf(email);
    expect(posicaoEmail, `Integrante ${email} não aparece na Equipe. Rodou o seeder?`).toBeGreaterThan(-1);

    let melhor: { id: number; distancia: number } | null = null;
    for (const m of html.matchAll(/\/equipe\/(\d+)\/editar/g)) {
        const distancia = Math.abs((m.index ?? 0) - posicaoEmail);
        if (!melhor || distancia < melhor.distancia) {
            melhor = { id: Number(m[1]), distancia };
        }
    }
    expect(melhor).not.toBeNull();
    return melhor!.id;
}

/**
 * Faz exatamente o que o formulário "Editar integrante" do CEO faz:
 * PUT /Dashboard/Admin/equipe/{id} com nome, e-mail, ativo e permissions[].
 *
 * Retorna `salvou: true` quando o sistema aceitou (redireciona para a Equipe)
 * e `salvou: false` quando a validação recusou (volta para a tela de edição).
 */
export async function definirPermissoes(
    ceo: APIRequestContext,
    id: number,
    permissoes: readonly string[],
    { ativo = true }: { ativo?: boolean } = {},
): Promise<{ salvou: boolean; location: string }> {
    const corpo = new URLSearchParams({
        _token: await csrfDaApi(ceo),
        _method: 'PUT',
        nome: COBAIA.nome,
        email: COBAIA.email,
        active: ativo ? '1' : '0',
    });
    permissoes.forEach((p) => corpo.append('permissions[]', p));

    const resposta = await ceo.post(rotas.atualizarIntegrante(id), {
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            // Em caso de erro de validação, o Laravel volta para a página de origem.
            Referer: BASE_URL + rotas.editarIntegrante(id),
        },
        data: corpo.toString(),
        maxRedirects: 0,
    });

    expect(resposta.status(), 'O CEO deveria conseguir enviar o formulário de Equipe').toBe(302);
    const location = resposta.headers()['location'] ?? '';
    const salvou = !location.includes('/editar');

    if (salvou) {
        // Consome a mensagem flash "atualizado com sucesso" para o modal dela
        // não abrir por cima da próxima tela que o CEO visitar.
        await ceo.get(location);
    }

    return { salvou, location };
}
