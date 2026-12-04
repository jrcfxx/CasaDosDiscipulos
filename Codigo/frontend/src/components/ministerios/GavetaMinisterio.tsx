import React, { useId, useMemo, useState } from "react";
import Gaveta, { ChipsMarcaveis, SecaoGaveta } from "../gerirUser/Gaveta";
import Icone from "../ui/Icone";
import type {
  CampoMinisterio,
  FuncaoMinisterio,
  MinisterioGestao,
  PessoaResumo,
  TipoCampo,
} from "../../services/ministerioService";

/** Campo em edição: as opções da lista ficam como texto (uma por linha) até salvar */
export interface CampoEdicao extends CampoMinisterio {
  opcoesTexto: string;
  _id: string;
}
export interface FuncaoEdicao extends FuncaoMinisterio {
  _id: string;
}

export interface FormMinisterio {
  id_ministerio?: number;
  nome: string;
  descricao: string;
  ativo: boolean;
  ordem: number;
  id_lideres: number[];
  id_paralelismos: number[];
  funcoes: FuncaoEdicao[];
  campos: CampoEdicao[];
  equipe: number[];
}

let seq = 0;
const novoId = () => `n${++seq}`;

export function formDoMinisterio(m: MinisterioGestao | null, ordem: number): FormMinisterio {
  if (!m) {
    return {
      nome: "",
      descricao: "",
      ativo: true,
      ordem,
      id_lideres: [],
      id_paralelismos: [],
      funcoes: [],
      campos: [],
      equipe: [],
    };
  }
  return {
    id_ministerio: m.id_ministerio,
    nome: m.nome,
    descricao: m.descricao || "",
    ativo: !!m.ativo,
    ordem: m.ordem,
    id_lideres: m.lideres.map((l) => l.id_usuario),
    id_paralelismos: m.id_paralelismos || [],
    funcoes: m.funcoes.map((f) => ({ ...f, _id: novoId() })),
    campos: m.campos.map((c) => ({ ...c, opcoesTexto: (c.opcoes || []).join("\n"), _id: novoId() })),
    equipe: m.equipe.map((p) => p.id_usuario),
  };
}

const TIPOS: Array<{ valor: TipoCampo; nome: string }> = [
  { valor: "texto", nome: "Texto curto" },
  { valor: "texto_longo", nome: "Texto longo" },
  { valor: "lista", nome: "Lista de opções" },
];

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Confere o formulário antes de enviar; devolve a primeira mensagem de erro */
export function validarForm(f: FormMinisterio): string | null {
  if (!f.nome.trim()) return "Informe o nome do ministério.";
  const nomes = new Set<string>();
  for (const fn of f.funcoes) {
    if (!fn.nome.trim()) return "Há uma função sem nome. Preencha ou remova.";
    const n = norm(fn.nome);
    if (nomes.has(n)) return `A função "${fn.nome.trim()}" aparece duas vezes.`;
    nomes.add(n);
    if (fn.vagas != null && (fn.vagas < 1 || fn.vagas > 99)) return `Vagas de "${fn.nome.trim()}": use de 1 a 99, ou deixe vazio para sem limite.`;
  }
  const rotulos = new Set<string>();
  for (const c of f.campos) {
    if (!c.rotulo.trim()) return "Há um campo da escala sem nome. Preencha ou remova.";
    const n = norm(c.rotulo);
    if (rotulos.has(n) || n === "observacoes") return `O campo "${c.rotulo.trim()}" está repetido.`;
    rotulos.add(n);
    if (c.tipo === "lista" && opcoesDe(c).length < 2) return `A lista "${c.rotulo.trim()}" precisa de pelo menos 2 opções.`;
  }
  return null;
}

export const opcoesDe = (c: CampoEdicao) => [...new Set(c.opcoesTexto.split("\n").map((o) => o.trim()).filter(Boolean))];

interface Props {
  form: FormMinisterio;
  setForm: React.Dispatch<React.SetStateAction<FormMinisterio>>;
  admin: boolean;
  pessoas: PessoaResumo[];
  outrosMinisterios: Array<{ id: number; nome: string }>;
  erro: string | null;
  onFechar: () => void;
  onSalvar: () => void;
  salvando: boolean;
}

/**
 * Painel do ministério: tudo o que define como ele aparece na escala.
 * Líder edita descrição, funções, campos e equipe; nome, situação, líderes e paralelismo são do admin.
 */
const GavetaMinisterio: React.FC<Props> = ({ form, setForm, admin, pessoas, outrosMinisterios, erro, onFechar, onSalvar, salvando }) => {
  const id = useId();
  const novo = !form.id_ministerio;
  const lideresPossiveis = pessoas.filter((p) => p.tipo === "lider" || p.tipo === "administrador" || form.id_lideres.includes(p.id_usuario));

  return (
    <Gaveta
      titulo={novo ? "Novo ministério" : form.nome || "Ministério"}
      subtitulo={novo ? "Crie a área e diga como ela aparece na escala" : "Como este ministério aparece na escala"}
      icone="igreja"
      onFechar={onFechar}
      onSalvar={onSalvar}
      salvando={salvando}
      rotuloSalvar={novo ? "Criar ministério" : "Salvar alterações"}
    >
      {erro && (
        <p className="gr-erro mi-erro" role="alert">
          <Icone nome="alerta" tamanho={15} /> {erro}
        </p>
      )}

      <SecaoGaveta titulo="Sobre">
        <div className="gr-grade">
          <div className="gr-campo gr-campo--inteiro">
            <label htmlFor={`${id}-nome`}>Nome</label>
            {admin ? (
              <input
                id={`${id}-nome`}
                value={form.nome}
                onChange={(e) => setForm((p) => ({ ...p, nome: e.target.value }))}
                placeholder="Ex.: Louvor, Mídia, Recepção"
                maxLength={100}
              />
            ) : (
              <p className="mi-fixo" id={`${id}-nome`}>{form.nome} <span className="gr-dica">Só o administrador muda o nome.</span></p>
            )}
          </div>
          <div className="gr-campo gr-campo--inteiro">
            <label htmlFor={`${id}-descricao`}>
              Descrição <span className="gr-opcional">(opcional)</span>
            </label>
            <textarea
              id={`${id}-descricao`}
              value={form.descricao}
              onChange={(e) => setForm((p) => ({ ...p, descricao: e.target.value }))}
              rows={2}
              maxLength={500}
            />
          </div>
          {admin && (
            <div className="gr-campo gr-campo--inteiro">
              <label className="gr-interruptor">
                <input
                  type="checkbox"
                  role="switch"
                  aria-label="Ministério ativo"
                  checked={form.ativo}
                  onChange={(e) => setForm((p) => ({ ...p, ativo: e.target.checked }))}
                />
                <span className="gr-interruptor__trilho" aria-hidden />
                <span>
                  <strong>Ministério ativo</strong>
                </span>
              </label>
            </div>
          )}
        </div>
      </SecaoGaveta>

      <SecaoGaveta
        titulo="Funções"
        descricao="Viram as colunas da escala. Vagas é quantas pessoas cabem por evento; deixe vazio para sem limite."
      >
        <EditorFuncoes funcoes={form.funcoes} onMudar={(funcoes) => setForm((p) => ({ ...p, funcoes }))} />
      </SecaoGaveta>

      <SecaoGaveta
        titulo="Informações ao escalar"
        descricao="Campos que o líder preenche para cada pessoa (ex.: Músicas, Tom, Câmera). Observações já vem sempre."
      >
        <EditorCampos campos={form.campos} onMudar={(campos) => setForm((p) => ({ ...p, campos }))} />
      </SecaoGaveta>

      <SecaoGaveta titulo="Equipe" descricao="Quem serve neste ministério. A escala sugere essas pessoas primeiro.">
        <SeletorPessoas
          pessoas={pessoas}
          marcados={form.equipe}
          onMudar={(equipe) => setForm((p) => ({ ...p, equipe }))}
        />
      </SecaoGaveta>

      {admin && (
        <>
          <SecaoGaveta titulo="Líderes" descricao="Montam a escala e editam este ministério. Aparecem usuários do tipo Líder.">
            <ChipsMarcaveis
              legenda="Líderes do ministério"
              opcoes={lideresPossiveis.map((u) => ({ id: u.id_usuario, nome: u.nome }))}
              marcados={form.id_lideres}
              onMudar={(ids) => setForm((p) => ({ ...p, id_lideres: ids }))}
              vazio="Nenhum líder cadastrado. Crie usuários do tipo Líder em Gerenciamento."
            />
          </SecaoGaveta>
          <SecaoGaveta
            titulo="Pode servir junto com"
            descricao="Por padrão ninguém fica em dois ministérios no mesmo evento. Marque os que podem dividir a mesma pessoa."
          >
            <ChipsMarcaveis
              legenda="Ministérios que podem compartilhar a mesma pessoa"
              opcoes={outrosMinisterios}
              marcados={form.id_paralelismos}
              onMudar={(ids) => setForm((p) => ({ ...p, id_paralelismos: ids }))}
              vazio="Cadastre outros ministérios para configurar."
            />
          </SecaoGaveta>
        </>
      )}
    </Gaveta>
  );
};

export default GavetaMinisterio;

function mover<T>(lista: T[], i: number, delta: number): T[] {
  const j = i + delta;
  if (j < 0 || j >= lista.length) return lista;
  const nova = [...lista];
  [nova[i], nova[j]] = [nova[j], nova[i]];
  return nova;
}

function BotoesOrdem({ i, total, nome, onMover, onRemover }: { i: number; total: number; nome: string; onMover: (d: number) => void; onRemover: () => void }) {
  return (
    <div className="mi-linha__acoes">
      <button type="button" className="mi-icone" onClick={() => onMover(-1)} disabled={i === 0} aria-label={`Subir ${nome}`}>
        <span aria-hidden>↑</span>
      </button>
      <button type="button" className="mi-icone" onClick={() => onMover(1)} disabled={i === total - 1} aria-label={`Descer ${nome}`}>
        <span aria-hidden>↓</span>
      </button>
      <button type="button" className="mi-icone mi-icone--perigo" onClick={onRemover} aria-label={`Remover ${nome}`}>
        <Icone nome="lixeira" tamanho={15} />
      </button>
    </div>
  );
}

function EditorFuncoes({ funcoes, onMudar }: { funcoes: FuncaoEdicao[]; onMudar: (f: FuncaoEdicao[]) => void }) {
  const id = useId();
  const mudar = (i: number, parcial: Partial<FuncaoEdicao>) => onMudar(funcoes.map((f, k) => (k === i ? { ...f, ...parcial } : f)));
  const adicionar = () => {
    const nova = { _id: novoId(), nome: "", vagas: null };
    onMudar([...funcoes, nova]);
    requestAnimationFrame(() => document.getElementById(`${id}-${nova._id}`)?.focus());
  };

  return (
    <div className="mi-editor">
      {funcoes.length === 0 ? (
        <p className="gr-dica">Sem funções: a escala mostra uma coluna só, com todo mundo junto.</p>
      ) : (
        <ol className="mi-lista">
          <li className="mi-linha mi-linha--cabeca" aria-hidden>
            <span>Função</span>
            <span>Vagas</span>
            <span />
          </li>
          {funcoes.map((f, i) => {
            const nome = f.nome.trim() || `função ${i + 1}`;
            return (
              <li key={f._id} className="mi-linha">
                <input
                  id={`${id}-${f._id}`}
                  className="mi-entrada"
                  value={f.nome}
                  onChange={(e) => mudar(i, { nome: e.target.value })}
                  placeholder="Ex.: Bateria, Story, Portaria"
                  aria-label={`Nome da ${nome}`}
                  maxLength={80}
                />
                <input
                  className="mi-entrada mi-entrada--vagas"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={99}
                  value={f.vagas ?? ""}
                  placeholder="∞"
                  title="Vazio = sem limite"
                  onChange={(e) => mudar(i, { vagas: e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value))) })}
                  aria-label={`Vagas de ${nome} por evento (vazio = sem limite)`}
                />
                <BotoesOrdem
                  i={i}
                  total={funcoes.length}
                  nome={nome}
                  onMover={(d) => onMudar(mover(funcoes, i, d))}
                  onRemover={() => onMudar(funcoes.filter((_, k) => k !== i))}
                />
              </li>
            );
          })}
        </ol>
      )}
      <button type="button" className="sc-btn sc-btn--contorno mi-adicionar" onClick={adicionar} disabled={funcoes.length >= 40}>
        <span aria-hidden>+</span> Adicionar função
      </button>
      {funcoes.some((f) => f.id_ministerio_funcao) && (
        <p className="gr-dica">Renomear não afeta escalas já feitas. Função removida que já foi usada fica guardada no histórico.</p>
      )}
    </div>
  );
}

function EditorCampos({ campos, onMudar }: { campos: CampoEdicao[]; onMudar: (c: CampoEdicao[]) => void }) {
  const id = useId();
  const mudar = (i: number, parcial: Partial<CampoEdicao>) => onMudar(campos.map((c, k) => (k === i ? { ...c, ...parcial } : c)));
  const adicionar = () => {
    const novo: CampoEdicao = { _id: novoId(), rotulo: "", tipo: "texto", opcoes: [], opcoesTexto: "" };
    onMudar([...campos, novo]);
    requestAnimationFrame(() => document.getElementById(`${id}-${novo._id}`)?.focus());
  };

  return (
    <div className="mi-editor">
      {campos.length > 0 && (
        <ol className="mi-lista">
          {campos.map((c, i) => {
            const nome = c.rotulo.trim() || `campo ${i + 1}`;
            return (
              <li key={c._id} className="mi-campo">
                <div className="mi-linha mi-linha--campo">
                  <input
                    id={`${id}-${c._id}`}
                    className="mi-entrada"
                    value={c.rotulo}
                    onChange={(e) => mudar(i, { rotulo: e.target.value })}
                    placeholder="Ex.: Músicas, Tom, Link"
                    aria-label={`Nome do ${nome}`}
                    maxLength={60}
                  />
                  <select
                    className="mi-entrada mi-entrada--tipo"
                    value={c.tipo}
                    onChange={(e) => mudar(i, { tipo: e.target.value as TipoCampo })}
                    aria-label={`Tipo do ${nome}`}
                  >
                    {TIPOS.map((t) => (
                      <option key={t.valor} value={t.valor}>
                        {t.nome}
                      </option>
                    ))}
                  </select>
                  <BotoesOrdem
                    i={i}
                    total={campos.length}
                    nome={nome}
                    onMover={(d) => onMudar(mover(campos, i, d))}
                    onRemover={() => onMudar(campos.filter((_, k) => k !== i))}
                  />
                </div>
                {c.tipo === "lista" && (
                  <div className="mi-opcoes">
                    <label htmlFor={`${id}-${c._id}-op`} className="gr-dica">
                      Opções, uma por linha
                    </label>
                    <textarea
                      id={`${id}-${c._id}-op`}
                      className="mi-entrada"
                      rows={3}
                      value={c.opcoesTexto}
                      onChange={(e) => mudar(i, { opcoesTexto: e.target.value })}
                      placeholder={"Câmera 1\nCâmera 2"}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <button type="button" className="sc-btn sc-btn--contorno mi-adicionar" onClick={adicionar} disabled={campos.length >= 20}>
        <span aria-hidden>+</span> Adicionar campo
      </button>
    </div>
  );
}

/** Equipe: quem já está aparece em chips; busca por nome para adicionar (funciona com centenas de pessoas) */
function SeletorPessoas({ pessoas, marcados, onMudar }: { pessoas: PessoaResumo[]; marcados: number[]; onMudar: (ids: number[]) => void }) {
  const id = useId();
  const [busca, setBusca] = useState("");
  const porId = useMemo(() => new Map(pessoas.map((p) => [p.id_usuario, p])), [pessoas]);
  const selecionados = marcados
    .map((i) => porId.get(i))
    .filter((p): p is PessoaResumo => !!p)
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const termo = norm(busca);
  const sugestoes = termo
    ? pessoas.filter((p) => !marcados.includes(p.id_usuario) && norm(p.nome).includes(termo)).slice(0, 8)
    : [];

  return (
    <div className="mi-editor">
      {selecionados.length === 0 ? (
        <p className="gr-dica">Ninguém na equipe ainda.</p>
      ) : (
        <ul className="mi-equipe" aria-label={`Equipe (${selecionados.length})`}>
          {selecionados.map((p) => (
            <li key={p.id_usuario} className="mi-pessoa">
              {p.nome}
              <button
                type="button"
                className="mi-pessoa__tirar"
                onClick={() => onMudar(marcados.filter((x) => x !== p.id_usuario))}
                aria-label={`Tirar ${p.nome} da equipe`}
              >
                <Icone nome="fechar" tamanho={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mi-busca">
        <label htmlFor={`${id}-busca`} className="sr-only">
          Buscar pessoa para adicionar
        </label>
        <Icone nome="busca" tamanho={16} />
        <input
          id={`${id}-busca`}
          type="search"
          className="mi-entrada"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Adicionar pessoa pelo nome"
          autoComplete="off"
        />
      </div>
      {termo && (
        <ul className="mi-sugestoes" aria-label="Pessoas encontradas">
          {sugestoes.length === 0 && <li className="gr-dica">Ninguém encontrado com esse nome.</li>}
          {sugestoes.map((p) => (
            <li key={p.id_usuario}>
              <button
                type="button"
                className="mi-sugestao"
                onClick={() => {
                  onMudar([...marcados, p.id_usuario]);
                  setBusca("");
                  document.getElementById(`${id}-busca`)?.focus();
                }}
              >
                <span aria-hidden>+</span> {p.nome}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
