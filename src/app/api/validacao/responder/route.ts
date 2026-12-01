import { NextRequest, NextResponse } from 'next/server';
import { alteraaiAdminSupabase } from '@/lib/alteraaiSupabase';
import { CONSULTORES_EMAIL_MAP, resolveUserByEmail } from '@/lib/consultoresAuth';
import { MONDAY_VALIDACAO_CONFIG } from '@/lib/mondayValidacaoConfig';
import { syncVisitsToMonday, MondaySyncVisitInput } from '@/lib/mondaySync';

const DEFAULT_VERSAO_ID = 'v-dezembro-2026-poloar';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const email = searchParams.get('email');
    const requestedVersaoId = searchParams.get('versao_id') || DEFAULT_VERSAO_ID;
    const requestedConsultor = searchParams.get('consultor');

    const user = resolveUserByEmail(email);
    if (!user.valid) {
      return NextResponse.json(
        {
          success: false,
          unauthorized: true,
          error: 'E-mail corporativo não autorizado para validação de roteiros.',
        },
        { status: 401 }
      );
    }

    const allConsultores = Object.values(CONSULTORES_EMAIL_MAP).map((c) => c.consultor);
    const targetConsultor = user.isAdmin
      ? requestedConsultor && allConsultores.includes(requestedConsultor)
        ? requestedConsultor
        : allConsultores[0]
      : user.consultor!;

    // Fetch distinct versions available for this consultant (or all if admin)
    const { data: versaoRows, error: verErr } = await alteraaiAdminSupabase
      .from('jp_validacoes')
      .select('versao_id, versao_nome, mes, ano, enviado_em')
      .order('enviado_em', { ascending: false })
      .limit(50);

    if (verErr) {
      return NextResponse.json({ success: false, error: verErr.message }, { status: 500 });
    }

    const seenVer = new Set<string>();
    const versoesDisponiveis: Array<{ versao_id: string; versao_nome: string }> = [];
    for (const row of versaoRows || []) {
      if (row.versao_id && !seenVer.has(row.versao_id)) {
        seenVer.add(row.versao_id);
        versoesDisponiveis.push({
          versao_id: row.versao_id,
          versao_nome: row.versao_nome || row.versao_id,
        });
      }
    }

    // Prioritize Cenário POLOAR at top of list if present
    versoesDisponiveis.sort((a, b) => {
      if (a.versao_id === DEFAULT_VERSAO_ID) return -1;
      if (b.versao_id === DEFAULT_VERSAO_ID) return 1;
      return 0;
    });

    const { data: validacao, error: valErr } = await alteraaiAdminSupabase
      .from('jp_validacoes')
      .select('*')
      .eq('versao_id', requestedVersaoId)
      .eq('consultor', targetConsultor)
      .maybeSingle();

    if (valErr) {
      return NextResponse.json({ success: false, error: valErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      user,
      validacao: validacao || null,
      versoesDisponiveis,
      consultoresDisponiveis: user.isAdmin ? allConsultores : [targetConsultor],
      mondayBoardUrl: MONDAY_VALIDACAO_CONFIG.boardUrl,
    });
  } catch (err: any) {
    console.error('Erro GET /api/validacao/responder:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, email, roteiro, observacao_geral } = body;

    const user = resolveUserByEmail(email);
    if (!user.valid) {
      return NextResponse.json(
        { success: false, unauthorized: true, error: 'E-mail corporativo não autorizado.' },
        { status: 401 }
      );
    }

    if (!id || !Array.isArray(roteiro)) {
      return NextResponse.json(
        { success: false, error: 'Parâmetros id e roteiro são obrigatórios.' },
        { status: 400 }
      );
    }

    const { data: existing, error: fetchErr } = await alteraaiAdminSupabase
      .from('jp_validacoes')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { success: false, error: 'Registro de validação não encontrado.' },
        { status: 404 }
      );
    }

    if (!user.isAdmin && existing.consultor !== user.consultor) {
      return NextResponse.json(
        { success: false, error: 'Você só pode validar o seu próprio roteiro.' },
        { status: 403 }
      );
    }

    // Build previous state map for smart Monday update posting
    const prevVisitMap = new Map<string, { status?: string; obs?: string }>();
    for (const d of Array.isArray(existing.roteiro) ? existing.roteiro : []) {
      for (const l of d.lojas || []) {
        if (l.monday_item_id) {
          prevVisitMap.set(String(l.monday_item_id), {
            status: l.status_validacao,
            obs: l.observacao || '',
          });
        }
      }
    }

    let totalVisitas = 0;
    let validadas = 0;
    let reavaliar = 0;
    let pendentes = 0;
    const mondayToSync: MondaySyncVisitInput[] = [];

    for (const dia of roteiro) {
      for (const loja of dia.lojas || []) {
        totalVisitas++;
        const st = (loja.status_validacao || 'pendente').toLowerCase();
        if (st === 'aprovado') validadas++;
        else if (st === 'reavaliar') reavaliar++;
        else pendentes++;

        if (loja.monday_item_id) {
          const prev = prevVisitMap.get(String(loja.monday_item_id));
          const changed =
            !prev ||
            prev.status !== loja.status_validacao ||
            (prev.obs || '') !== (loja.observacao || '');

          if (changed || st !== 'pendente') {
            mondayToSync.push({
              monday_item_id: String(loja.monday_item_id),
              status_validacao: loja.status_validacao,
              motivo_categoria: loja.motivo_categoria || null,
              observacao: loja.observacao || '',
              decisao_gestor: loja.decisao_gestor || null,
              obs_gestor: loja.obs_gestor || '',
              postUpdateOnReavaliar:
                changed && st === 'reavaliar' && Boolean((loja.observacao || '').trim()),
              consultor: existing.consultor,
              data: dia.data,
              filial: loja.filial || loja.nome_pdv || '',
            });
          }
        }
      }
    }

    const novoStatus =
      reavaliar > 0 ? 'Com Apontamentos' : pendentes === 0 ? 'Validado' : 'Em Andamento';

    const { data: updated, error: updErr } = await alteraaiAdminSupabase
      .from('jp_validacoes')
      .update({
        status: novoStatus,
        total_visitas: totalVisitas,
        visitas_validadas: validadas,
        visitas_reavaliar: reavaliar,
        roteiro,
        observacao_geral: observacao_geral ?? existing.observacao_geral ?? null,
        respondido_em: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (updErr) {
      return NextResponse.json({ success: false, error: updErr.message }, { status: 500 });
    }

    const mondaySync = await syncVisitsToMonday(mondayToSync);

    return NextResponse.json({
      success: true,
      message: 'Validação salva e sincronizada com o Monday!',
      validacao: updated,
      mondaySync,
    });
  } catch (err: any) {
    console.error('Erro POST /api/validacao/responder:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

