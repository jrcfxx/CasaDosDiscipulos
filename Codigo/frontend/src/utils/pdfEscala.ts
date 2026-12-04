/**
 * PDFs da escala, desenhados a partir dos dados (e não da tela):
 *  - Planilha: uma tabela por ministério (linhas = cultos, colunas = funções), em paisagem;
 *  - Agenda: cada culto com quem serve em cada área, em lista corrida (retrato);
 *  - Calendário: o mês numa página, com os cultos de cada dia (paisagem);
 *  - Minhas escalas: os próximos serviços da pessoa, com quem serve junto.
 */
import { COR, type Rgb } from "./pdfMarca";
import { DocumentoPdf, TOM, mistura, nomeCurto, type Conteudo, type LinhaTabela, type Segmento } from "./pdfDocumento";
import { funcaoDe } from "./funcaoEscala";
import type { EventoUnificado, MinhaEscala, SlotInstrumento } from "../services/escalaService";
import { garantirEstruturas } from "../hooks/useEstruturaMinisterios";

const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const dataLocal = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`);
const pad = (n: number) => String(n).padStart(2, "0");
const faixaHorario = (ini?: string, fim?: string) => (ini ? (fim ? `${ini}–${fim}` : ini) : "");
const ordenarEventos = (evs: EventoUnificado[]) =>
  [...evs].sort((a, b) => `${a.data} ${a.horaInicio}`.localeCompare(`${b.data} ${b.horaInicio}`));
const nomeMes = (iso: string) => {
  const d = dataLocal(iso);
  return `${MESES[d.getMonth()]} ${d.getFullYear()}`;
};
const faltam = (n: number) => (n === 1 ? "falta 1" : `faltam ${n}`);
const slotsDe = (ev: EventoUnificado) => Object.values(ev.instrumentos || {}).sort((a, b) => (a.ordem || 0) - (b.ordem || 0));

/** Áreas na ordem em que aparecem na escala, com as funções (colunas) de cada uma */
function areasDoPeriodo(eventos: EventoUnificado[]) {
  const areas = new Map<string, { nome: string; ordem: number; colunas: Map<string, { nome: string; ordem: number }> }>();
  for (const ev of eventos) {
    for (const s of slotsDe(ev)) {
      const a = areas.get(s.areaNome) ?? { nome: s.areaNome, ordem: s.ordem ?? 0, colunas: new Map() };
      a.ordem = Math.min(a.ordem, s.ordem ?? 0);
      if (!a.colunas.has(s.tipo)) a.colunas.set(s.tipo, { nome: s.tipo === "_geral" ? "" : s.nome, ordem: s.ordem ?? 0 });
      areas.set(s.areaNome, a);
    }
  }
  return [...areas.values()]
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome))
    .map((a) => {
      const colunas = [...a.colunas.entries()].sort(([ta, x], [tb, y]) => Number(ta === "_geral") - Number(tb === "_geral") || x.ordem - y.ordem);
      return {
        nome: a.nome,
        colunas: colunas.map(([tipo, c]) => ({ tipo, nome: tipo === "_geral" ? (colunas.length > 1 ? "Outros" : "Equipe") : c.nome })),
      };
    });
}

/** Nomes do slot, um por linha; rascunho em itálico cinza */
function nomesDoSlot(s: SlotInstrumento): Segmento[] {
  const rascunho = s.publicada === false;
  return s.membros
    .map((m) => nomeCurto(m.usuario.nome))
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .map((n, i) => ({ t: (i ? "\n" : "") + n, estilo: rascunho ? "italic" : "normal", cor: rascunho ? TOM.suave : undefined }));
}

const colunaData = (ev: EventoUnificado): Conteudo => {
  const d = dataLocal(ev.data);
  return [
    { t: `${DIAS_CURTOS[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`, estilo: "bold", cor: COR.marinho },
    { t: ev.horaInicio ? `  ${ev.horaInicio}` : "", cor: TOM.suave },
    { t: `\n${ev.nome}`, cor: TOM.suave },
  ];
};

const temRascunho = (eventos: EventoUnificado[]) => eventos.some((ev) => slotsDe(ev).some((s) => s.publicada === false && s.membros.length));

// ---------------------------------------------------------------- planilha

export async function pdfEscalaPlanilha(titulo: string, eventos: EventoUnificado[], opcoes: { blob?: boolean } = {}) {
  const evs = ordenarEventos(eventos);
  const areas = areasDoPeriodo(evs);
  const pessoas = new Set(evs.flatMap((ev) => slotsDe(ev).flatMap((s) => s.membros.map((m) => m.usuario.id))));
  const doc = await DocumentoPdf.criar({
    titulo,
    paisagem: true,
    subtitulo: `${evs.length} ${evs.length === 1 ? "culto" : "cultos"} · ${pessoas.size} pessoas servindo · uma tabela por ministério`,
  });
  if (!evs.length) {
    doc.paragrafo("Nenhum culto neste período.", { cor: TOM.suave });
    return doc.gerar({ blob: opcoes.blob });
  }
  const variosMeses = new Set(evs.map((e) => e.data.slice(0, 7))).size > 1;
  const vazio: Rgb = mistura(COR.grafite, [255, 255, 255], 0.04);

  for (const area of areas) {
    const evsArea = evs.filter((ev) => slotsDe(ev).some((s) => s.areaNome === area.nome));
    const linhas: LinhaTabela[] = [];
    let mesAtual = "";
    let preenchidas = 0;
    let abertas = 0;
    for (const ev of evsArea) {
      const mes = ev.data.slice(0, 7);
      if (variosMeses && mes !== mesAtual) linhas.push({ celulas: [], faixa: nomeMes(ev.data) });
      mesAtual = mes;
      const celulas = area.colunas.map((col) => {
        const s = slotsDe(ev).find((x) => x.areaNome === area.nome && x.tipo === col.tipo);
        if (!s) return { conteudo: [{ t: "—", cor: TOM.fraco }] as Segmento[], alinhar: "center" as const, fundo: vazio };
        preenchidas += s.membros.length;
        const falta = s.limite != null ? Math.max(0, s.limite - s.membros.length) : 0;
        abertas += falta;
        return {
          conteudo: nomesDoSlot(s),
          nota: falta ? { t: faltam(falta), estilo: "semi" as const, cor: TOM.alerta } : undefined,
        };
      });
      linhas.push({ celulas: [colunaData(ev), ...celulas] });
    }
    doc.secao(area.nome, {
      detalhe: `${preenchidas} ${preenchidas === 1 ? "escalação" : "escalações"}${abertas ? ` · ${abertas} ${abertas === 1 ? "vaga aberta" : "vagas abertas"}` : ""}`,
      junto: 70,
    });
    doc.tabela({
      colunas: [{ titulo: "Culto", max: 150 }, ...area.colunas.map((c) => ({ titulo: c.nome, max: 150 }))],
      linhas,
      tam: 8,
    });
  }
  doc.espaco(8);
  doc.legenda([
    { exemplo: { t: "—", cor: TOM.fraco }, texto: "função que não acontece nesse culto" },
    { exemplo: { t: "faltam 2", estilo: "semi", cor: TOM.alerta }, texto: "vagas ainda abertas" },
    ...(temRascunho(evs) ? [{ exemplo: { t: "Nome", estilo: "italic" as const, cor: TOM.suave }, texto: "rascunho (ainda não publicado)" }] : []),
  ]);
  return doc.gerar({ blob: opcoes.blob });
}

// ---------------------------------------------------------------- bloco de um culto (agenda e minhas escalas)

interface LinhaBloco {
  rotulo: string;
  conteudo: Conteudo;
  destaque?: boolean;
}

function blocoCulto(
  doc: DocumentoPdf,
  d: Date,
  titulo: string,
  hora: string,
  linhas: LinhaBloco[],
  opcoes: { etiqueta?: string; destaque?: boolean } = {}
) {
  const { pdf } = doc;
  const LARG_DATA = 46;
  const x = doc.x0 + LARG_DATA + 12;
  const largura = doc.util - LARG_DATA - 12;
  const ROTULO = Math.min(110, largura * 0.24);
  const tam = 8.4;
  const entre = tam * 1.42;

  const cab = doc.quebrar(
    [
      { t: titulo, estilo: "bold", cor: COR.marinho },
      { t: hora ? `   ${hora}` : "", cor: TOM.suave },
      ...(opcoes.etiqueta ? [{ t: `   ${opcoes.etiqueta}`, estilo: "semi" as const, cor: TOM.alerta }] : []),
    ],
    largura,
    10
  );
  const hCab = cab.length * 14 + 4;
  const quebradas = linhas.map((l) => ({ l, q: doc.quebrar(l.conteudo, largura - ROTULO - 8, tam) }));
  const hLinhas = quebradas.map(({ q }) => Math.max(1, q.length) * entre + 3);
  const total = Math.max(48, hCab + hLinhas.reduce((s, h) => s + h, 0)) + 14;

  // Inteiro numa página sempre que cabe; se for maior que uma página, segue linha a linha
  doc.garantir(Math.min(total, doc.base - 60));
  const y0 = doc.y;
  if (opcoes.destaque) {
    pdf.setFillColor(...TOM.caixa);
    pdf.roundedRect(doc.x0 - 6, y0 - 4, doc.util + 12, Math.min(total, doc.base - y0 + 4), 6, 6, "F");
  }
  // data
  pdf.setFillColor(...(opcoes.destaque ? COR.marinho : TOM.faixa));
  pdf.roundedRect(doc.x0, y0 + 2, LARG_DATA, 44, 5, 5, "F");
  const corData: Rgb = opcoes.destaque ? TOM.branco : COR.marinho;
  doc.fonte("bold", 6.5);
  pdf.setTextColor(...corData);
  pdf.text(DIAS_CURTOS[d.getDay()].toUpperCase(), doc.x0 + LARG_DATA / 2, y0 + 12, { align: "center" });
  doc.fonteTitulo(17);
  pdf.text(String(d.getDate()), doc.x0 + LARG_DATA / 2, y0 + 31, { align: "center" });
  doc.fonte("semi", 6.5);
  pdf.text(MESES_CURTOS[d.getMonth()].toUpperCase(), doc.x0 + LARG_DATA / 2, y0 + 41, { align: "center" });

  doc.escrever(cab, x, y0 + 2, 10, 14);
  doc.y = y0 + 2 + hCab;
  quebradas.forEach(({ l, q }, i) => {
    const h = hLinhas[i];
    if (doc.garantir(h)) doc.y += 2;
    doc.fonte("semi", 6.8);
    pdf.setTextColor(...(l.destaque ? COR.marinho : TOM.suave));
    pdf.setCharSpace(0.5);
    pdf.text(doc.caber(l.rotulo.toUpperCase(), ROTULO - 4, "semi", 6.8), x, doc.y + entre * 0.68);
    pdf.setCharSpace(0);
    doc.escrever(q, x + ROTULO + 8, doc.y, tam, entre);
    doc.y += h;
  });
  doc.y = Math.max(doc.y, y0 + 50) + 6;
  pdf.setDrawColor(...TOM.linha);
  pdf.setLineWidth(0.5);
  if (!opcoes.destaque) pdf.line(doc.x0, doc.y, doc.x0 + doc.util, doc.y);
  doc.y += 8;
}

/** "Ana Souza (Vocal), Bruno Lima (Violão)" — nomes inteiros, função em cinza; vagas abertas em laranja */
function pessoasDaArea(slots: SlotInstrumento[], destacarId?: number): Segmento[] {
  const segs: Segmento[] = [];
  let falta = 0;
  for (const s of slots) {
    for (const m of [...s.membros].sort((a, b) => a.usuario.nome.localeCompare(b.usuario.nome, "pt-BR"))) {
      if (segs.length) segs.push({ t: ",  " });
      const funcao = s.tipo !== "_geral" ? s.nome : funcaoDe(m.detalhes, s.areaNome, s.id_ministerio) || "";
      segs.push({ t: m.usuario.nome, estilo: m.usuario.id === destacarId ? "bold" : s.publicada === false ? "italic" : "normal" });
      if (funcao) segs.push({ t: ` (${funcao})`, cor: TOM.suave });
    }
    if (s.limite != null) falta += Math.max(0, s.limite - s.membros.length);
  }
  if (!segs.length) segs.push({ t: "Ninguém escalado", estilo: "italic", cor: TOM.fraco });
  if (falta) segs.push({ t: `   · ${faltam(falta)}`, estilo: "semi", cor: TOM.alerta });
  return segs;
}

// ---------------------------------------------------------------- agenda

export async function pdfEscalaAgenda(titulo: string, eventos: EventoUnificado[], opcoes: { blob?: boolean } = {}) {
  await garantirEstruturas();
  const evs = ordenarEventos(eventos);
  const doc = await DocumentoPdf.criar({
    titulo,
    subtitulo: `${evs.length} ${evs.length === 1 ? "culto" : "cultos"} · quem serve em cada área`,
  });
  if (!evs.length) doc.paragrafo("Nenhum culto neste período.", { cor: TOM.suave });
  let mes = "";
  for (const ev of evs) {
    if (ev.data.slice(0, 7) !== mes && evs.some((e) => e.data.slice(0, 7) !== ev.data.slice(0, 7))) {
      doc.secao(nomeMes(ev.data).replace(/^./, (c) => c.toUpperCase()), { junto: 70 });
      doc.y += 4;
    }
    mes = ev.data.slice(0, 7);
    const porArea = new Map<string, SlotInstrumento[]>();
    for (const s of slotsDe(ev)) porArea.set(s.areaNome, [...(porArea.get(s.areaNome) || []), s]);
    const linhas = [...porArea.entries()].map(([area, slots]) => ({ rotulo: area, conteudo: pessoasDaArea(slots) }));
    if (!linhas.length) linhas.push({ rotulo: "Equipe", conteudo: [{ t: "Nenhuma área nesse culto", estilo: "italic", cor: TOM.fraco }] });
    const etiqueta = ev.status === "cancelada" ? "CANCELADO" : slotsDe(ev).some((s) => s.publicada === false) ? "RASCUNHO" : undefined;
    blocoCulto(doc, dataLocal(ev.data), ev.nome, faixaHorario(ev.horaInicio, ev.horaFim), linhas, { etiqueta });
  }
  return doc.gerar({ blob: opcoes.blob });
}

// ---------------------------------------------------------------- calendário

export async function pdfEscalaCalendario(titulo: string, ano: number, mes: number, eventos: EventoUnificado[], opcoes: { blob?: boolean } = {}) {
  const evs = ordenarEventos(eventos).filter((e) => e.data.startsWith(`${ano}-${pad(mes)}`));
  const doc = await DocumentoPdf.criar({
    titulo,
    paisagem: true,
    subtitulo: `${evs.length} ${evs.length === 1 ? "culto" : "cultos"} no mês`,
  });
  const { pdf } = doc;
  const primeiro = new Date(ano, mes - 1, 1);
  const diasNoMes = new Date(ano, mes, 0).getDate();
  const semanas = Math.ceil((primeiro.getDay() + diasNoMes) / 7);
  const wCel = doc.util / 7;
  const hCab = 16;
  const hCel = (doc.base - doc.y - hCab) / semanas;

  // cabeçalho dos dias
  pdf.setFillColor(...COR.marinho);
  pdf.rect(doc.x0, doc.y, doc.util, hCab, "F");
  DIAS.forEach((d, i) => {
    doc.fonte("bold", 7);
    pdf.setTextColor(...TOM.branco);
    pdf.setCharSpace(0.8);
    pdf.text(d.toUpperCase(), doc.x0 + i * wCel + wCel / 2, doc.y + 10.8, { align: "center" });
    pdf.setCharSpace(0);
  });
  const y0 = doc.y + hCab;
  const hoje = new Date();
  for (let c = 0; c < semanas * 7; c++) {
    const dia = c - primeiro.getDay() + 1;
    const x = doc.x0 + (c % 7) * wCel;
    const y = y0 + Math.floor(c / 7) * hCel;
    const dentro = dia >= 1 && dia <= diasNoMes;
    if (!dentro) {
      pdf.setFillColor(...mistura(COR.grafite, [255, 255, 255], 0.035));
      pdf.rect(x, y, wCel, hCel, "F");
    }
    pdf.setDrawColor(...TOM.linha);
    pdf.setLineWidth(0.5);
    pdf.rect(x, y, wCel, hCel, "S");
    if (!dentro) continue;
    const ehHoje = hoje.getFullYear() === ano && hoje.getMonth() === mes - 1 && hoje.getDate() === dia;
    doc.fonte("bold", 9);
    pdf.setTextColor(...(ehHoje ? COR.laranjaEscuro : COR.marinho));
    pdf.text(String(dia), x + 6, y + 13);
    const doDia = evs.filter((e) => Number(e.data.slice(8, 10)) === dia);
    let cy = y + 18;
    const limite = y + hCel - 4;
    for (const [i, ev] of doDia.entries()) {
      const linhas = doc.quebrar(
        [
          { t: ev.horaInicio ? `${ev.horaInicio} ` : "", estilo: "bold", cor: COR.marinho },
          { t: ev.nome, cor: ev.status === "cancelada" ? TOM.fraco : TOM.texto },
        ],
        wCel - 14,
        7.2
      ).slice(0, 2);
      const h = linhas.length * 9.4 + 4;
      const restantes = doDia.length - i;
      if (cy + h > limite || (restantes > 1 && cy + h + 10 > limite)) {
        doc.fonte("semi", 6.8);
        pdf.setTextColor(...TOM.suave);
        pdf.text(`+${restantes} ${restantes === 1 ? "culto" : "cultos"}`, x + 6, Math.min(limite, cy + 8));
        break;
      }
      pdf.setFillColor(...TOM.listra);
      pdf.roundedRect(x + 4, cy - 1, wCel - 8, h, 2.5, 2.5, "F");
      pdf.setFillColor(...COR.marinho);
      pdf.rect(x + 4, cy - 1, 1.8, h, "F");
      doc.escrever(linhas, x + 9, cy + 1, 7.2, 9.4);
      cy += h + 3;
    }
  }
  doc.y = doc.base;
  return doc.gerar({ blob: opcoes.blob });
}

// ---------------------------------------------------------------- minhas escalas

export async function pdfMinhasEscalas(nome: string, itens: MinhaEscala[], idUsuario?: number, opcoes: { blob?: boolean } = {}) {
  await garantirEstruturas();
  const lista = [...itens].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const doc = await DocumentoPdf.criar({
    titulo: "Minhas escalas",
    subtitulo: `${nome ? `${nome} · ` : ""}${lista.length} ${lista.length === 1 ? "serviço" : "serviços"} nos próximos meses`,
  });
  if (!lista.length) doc.paragrafo("Você não tem escalas nos próximos meses.", { cor: TOM.suave });
  const hora = (iso?: string | null) => (iso ? new Date(iso).toTimeString().slice(0, 5) : "");
  let mes = "";
  lista.forEach((it, i) => {
    const d = new Date(it.inicio);
    const chave = `${d.getFullYear()}-${d.getMonth()}`;
    if (chave !== mes) {
      doc.secao(`${MESES[d.getMonth()].replace(/^./, (c) => c.toUpperCase())} ${d.getFullYear()}`, { junto: 70 });
      doc.y += 4;
    }
    mes = chave;
    const minha = funcaoDe(it.detalhes, it.area);
    const linhas: LinhaBloco[] = [{ rotulo: "Você serve", conteudo: [{ t: it.area, estilo: "bold" }, { t: minha ? ` · ${minha}` : "" }], destaque: true }];
    const comigo = it.equipe.find((g) => g.nome === it.area);
    const colegas = (comigo?.pessoas || []).filter((p) => p.id !== idUsuario);
    if (colegas.length) {
      const segs: Segmento[] = [];
      for (const p of colegas) {
        if (segs.length) segs.push({ t: ",  " });
        segs.push({ t: p.nome });
        const f = funcaoDe(p.detalhes, it.area);
        if (f) segs.push({ t: ` (${f})`, cor: TOM.suave });
      }
      linhas.push({ rotulo: "Com você", conteudo: segs });
    }
    const outras = it.equipe.filter((g) => g.nome !== it.area && g.pessoas.length);
    if (outras.length) {
      const segs: Segmento[] = [];
      outras.forEach((g, k) => {
        segs.push({ t: `${k ? "   " : ""}${g.nome}: `, estilo: "semi", cor: TOM.suave });
        segs.push({ t: g.pessoas.map((p) => nomeCurto(p.nome)).join(", "), cor: TOM.suave });
      });
      linhas.push({ rotulo: "Outras áreas", conteudo: segs });
    }
    const etiqueta = it.evento.status === "cancelada" ? "CANCELADO" : undefined;
    blocoCulto(doc, d, it.evento.nome, faixaHorario(hora(it.inicio), hora(it.fim)), linhas, { etiqueta, destaque: i === 0 });
  });
  return doc.gerar({ blob: opcoes.blob });
}

export { DIAS_CURTOS };
