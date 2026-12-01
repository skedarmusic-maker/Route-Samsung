import { MONDAY_VALIDACAO_CONFIG } from './mondayValidacaoConfig';

const MONDAY_API_URL = 'https://api.monday.com/v2';

export interface MondaySyncVisitInput {
  monday_item_id?: string;
  status_validacao?: string;
  motivo_categoria?: string | null;
  observacao?: string;
  decisao_gestor?: string | null;
  obs_gestor?: string;
  postUpdateOnReavaliar?: boolean;
  consultor?: string;
  data?: string;
  filial?: string;
}

export interface MondaySyncResult {
  synced: number;
  failed: number;
  skipped: boolean;
  reason?: string;
}

function mapStatusValidacaoLabel(status?: string): string {
  const s = (status || '').toLowerCase().trim();
  if (s === 'aprovado') return 'Aprovado';
  if (s === 'reavaliar') return 'Reavaliar';
  return 'Pendente';
}

function mapDecisaoGestorLabel(decisao?: string | null): string {
  const d = (decisao || '').toLowerCase().trim();
  if (d === 'aceito') return 'Aceito';
  if (d === 'negado') return 'Negado';
  return 'Pendente';
}

async function callMondayGraphQL(token: string, query: string, variables: Record<string, any>) {
  const res = await fetch(MONDAY_API_URL, {
    method: 'POST',
    headers: {
      Authorization: token,
      'Content-Type': 'application/json',
      'API-Version': '2024-10',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    throw new Error(`Monday HTTP ${res.status}`);
  }

  const json = await res.json();
  if (json.errors && json.errors.length > 0) {
    throw new Error(JSON.stringify(json.errors));
  }
  return json.data;
}

export async function syncVisitsToMonday(visits: MondaySyncVisitInput[]): Promise<MondaySyncResult> {
  const token = process.env.MONDAY_API_TOKEN;
  if (!token || !MONDAY_VALIDACAO_CONFIG.boardId) {
    return {
      synced: 0,
      failed: 0,
      skipped: true,
      reason: 'MONDAY_API_TOKEN or boardId not configured',
    };
  }

  const targets = visits.filter((v) => Boolean(v.monday_item_id));
  if (targets.length === 0) {
    return { synced: 0, failed: 0, skipped: false };
  }

  const cols = MONDAY_VALIDACAO_CONFIG.columns;
  const mutation = `
    mutation ($boardId: ID!, $itemId: ID!, $columnValues: JSON!) {
      change_multiple_column_values(
        board_id: $boardId,
        item_id: $itemId,
        column_values: $columnValues,
        create_labels_if_missing: true
      ) {
        id
      }
    }
  `;

  const updateMutation = `
    mutation ($itemId: ID!, $body: String!) {
      create_update(item_id: $itemId, body: $body) {
        id
      }
    }
  `;

  let synced = 0;
  let failed = 0;

  const BATCH_SIZE = 5;
  for (let i = 0; i < targets.length; i += BATCH_SIZE) {
    const batch = targets.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (v) => {
        try {
          const columnValues: Record<string, any> = {
            [cols.validacao]: { label: mapStatusValidacaoLabel(v.status_validacao) },
            [cols.motivo]: v.motivo_categoria || '',
            [cols.observacao]: { text: v.observacao || '' },
            [cols.decisaoGestor]: { label: mapDecisaoGestorLabel(v.decisao_gestor) },
          };

          await callMondayGraphQL(token, mutation, {
            boardId: MONDAY_VALIDACAO_CONFIG.boardId,
            itemId: String(v.monday_item_id),
            columnValues: JSON.stringify(columnValues),
          });

          if (v.postUpdateOnReavaliar && v.status_validacao === 'reavaliar' && (v.observacao || '').trim()) {
            const obsBody = `⚠️ Apontamento em campo (${v.consultor || 'Consultor'} - ${v.data || ''}):\nPDV: ${v.filial || ''}\nMotivo: ${v.motivo_categoria || 'Não especificado'}\nObservação: ${(v.observacao || '').trim()}`;
            await callMondayGraphQL(token, updateMutation, {
              itemId: String(v.monday_item_id),
              body: obsBody,
            }).catch(() => null);
          }

          synced++;
        } catch (err) {
          console.error(`Erro ao sincronizar item ${v.monday_item_id} com Monday:`, err);
          failed++;
        }
      })
    );
  }

  return { synced, failed, skipped: false };
}

