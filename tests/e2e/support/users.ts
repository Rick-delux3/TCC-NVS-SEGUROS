/**
 * Usuários criados por database/seeders/E2EPermissionsSeeder.php.
 * Mantenha os dados em sincronia com o seeder.
 */
export const BASE_URL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8000';

export const PASSWORD = 'E2e@Teste123';

/** Lead que já tem análises no banco de dev. Troque com E2E_LEAD_ID=... */
export const LEAD_ID = Number(process.env.E2E_LEAD_ID ?? 5);

export type Perfil = 'ceo' | 'visualizar' | 'solicitar' | 'semVisualizar' | 'cobaia';

type Usuario = {
    /** 'ceo' entra por CPF em /ceo/admin/login/form; 'integrante' por e-mail em /admin/login/form */
    tipo: 'ceo' | 'integrante';
    login: string;
    descricao: string;
};

export const USUARIOS: Record<Perfil, Usuario> = {
    ceo: { tipo: 'ceo', login: '11144477735', descricao: 'CEO (acesso total)' },
    visualizar: { tipo: 'integrante', login: 'e2e.visualizar@teste.local', descricao: 'Integrante só com "Visualizar análises"' },
    solicitar: { tipo: 'integrante', login: 'e2e.solicitar@teste.local', descricao: 'Integrante com "Visualizar" + "Solicitar"' },
    semVisualizar: { tipo: 'integrante', login: 'e2e.sem-visualizar@teste.local', descricao: 'Integrante com "Solicitar" mas SEM "Visualizar"' },
    cobaia: { tipo: 'integrante', login: 'e2e.cobaia@teste.local', descricao: 'Integrante cobaia (permissões variam por teste)' },
};

export const USUARIO_INATIVO = 'e2e.inativo@teste.local';

export const COBAIA = { nome: 'E2E Cobaia', email: 'e2e.cobaia@teste.local' };

/** Chaves de permissão (app/Support/CorretorPermissions.php). */
export const P = {
    verLeads: 'leads.visualizar',
    editarLeads: 'lead.editar',
    vincularImobiliaria: 'leads.vincular-imobiliaria',
    verTags: 'tags.visualizar',
    gerenciarTags: 'tags.gerenciar',
    verAnalises: 'analises.visualizar',
    criarAnalises: 'analises.criar',
    verImobiliarias: 'imobiliarias.visualizar',
    cadastrarImobiliarias: 'imobiliarias.cadastrar',
    editarImobiliarias: 'imobiliarias.editar',
    removerImobiliarias: 'imobiliarias.remover',
} as const;

export const TODAS_AS_PERMISSOES = Object.values(P);

/** Arquivo onde a sessão logada de cada perfil fica salva. */
export const authFile = (perfil: Perfil) => `tests/e2e/.auth/${perfil}.json`;

export const rotas = {
    dashboardAdmin: '/Dashboard/Admin',
    leads: '/Dashboard/Admin/leads',
    imobiliarias: '/Dashboard/Admin/imobiliarias',
    cadastrarImobiliaria: '/Dashboard/Admin/imobiliarias/criar',
    equipe: '/Dashboard/Admin/equipe',
    editarIntegrante: (id: number) => `/Dashboard/Admin/equipe/${id}/editar`,
    atualizarIntegrante: (id: number) => `/Dashboard/Admin/equipe/${id}`,
    editarLead: (leadId = LEAD_ID) => `/Dashboard/Admin/leads/${leadId}`,
    vincularLead: (leadId = LEAD_ID) => `/Dashboard/Admin/leads/${leadId}/imobiliaria`,
    tagDoLead: (leadId = LEAD_ID) => `/Dashboard/Admin/admin/leads/${leadId}/result-tag`,
    analisesDoLead: (leadId = LEAD_ID) => `/Dashboard/Admin/leads/${leadId}/analises`,
    dadosDoLead: (leadId = LEAD_ID) => `/Dashboard/Admin/leads/${leadId}/analises/dados`,
    dashboardImobiliaria: '/Dashboard/User',
};
