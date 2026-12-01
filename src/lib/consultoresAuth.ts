export interface ConsultorIdentity {
  consultor: string;
  rota: string;
  nomeCurto: string;
}

export const CONSULTORES_EMAIL_MAP: Record<string, ConsultorIdentity> = {
  'diogo.santos@protrademkt.com.br': {
    consultor: 'DIOGO DO NASCIMENTO SANTOS',
    rota: 'RJ',
    nomeCurto: 'Diogo Santos',
  },
  'giovanna.mendes@protrademkt.com.br': {
    consultor: 'GIOVANNA MENDES',
    rota: 'SPI_1',
    nomeCurto: 'Giovanna Mendes',
  },
  'liedy.gomes@protrademkt.com.br': {
    consultor: 'LIEDY AQUINO GOMES DOS SANTOS',
    rota: 'SPC1',
    nomeCurto: 'Liedy Aquino',
  },
  'luiz.falcao@protrademkt.com.br': {
    consultor: 'LUIZ FALCAO DE SOUZA NETO',
    rota: 'NE_2',
    nomeCurto: 'Luiz Falcão',
  },
  'marcio.pereira@protrademkt.com.br': {
    consultor: 'MARCIO JOSE FLORES PEREIRA',
    rota: 'SUL_1',
    nomeCurto: 'Márcio Pereira',
  },
};

export const ADMIN_EMAILS: string[] = [
  'gabriel.amorim@protrademkt.com.br',
  'natalia.carvalho@protrademkt.com.br',
  'manuela.gb@samsung.com',
];

export interface ResolvedValidacaoUser {
  valid: boolean;
  isAdmin: boolean;
  consultor: string | null;
  rota: string | null;
  nomeCurto: string | null;
  email: string;
}

export function resolveUserByEmail(rawEmail: string | null | undefined): ResolvedValidacaoUser {
  const email = (rawEmail || '').trim().toLowerCase();
  if (!email) {
    return { valid: false, isAdmin: false, consultor: null, rota: null, nomeCurto: null, email: '' };
  }

  if (ADMIN_EMAILS.includes(email)) {
    const labelMap: Record<string, string> = {
      'gabriel.amorim@protrademkt.com.br': 'Gabriel Amorim',
      'natalia.carvalho@protrademkt.com.br': 'Natália Carvalho',
      'manuela.gb@samsung.com': 'Manuela Bezerra',
    };
    return {
      valid: true,
      isAdmin: true,
      consultor: null,
      rota: 'GESTÃO',
      nomeCurto: labelMap[email] || email.split('@')[0],
      email,
    };
  }

  const found = CONSULTORES_EMAIL_MAP[email];
  if (found) {
    return {
      valid: true,
      isAdmin: false,
      consultor: found.consultor,
      rota: found.rota,
      nomeCurto: found.nomeCurto,
      email,
    };
  }

  return { valid: false, isAdmin: false, consultor: null, rota: null, nomeCurto: null, email };
}

