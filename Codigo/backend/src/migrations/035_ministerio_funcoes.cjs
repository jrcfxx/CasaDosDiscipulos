/**
 * Funções e campos da escala configuráveis por ministério (antes ficavam fixos no código,
 * escolhidos pelo NOME do ministério — "louvor", "som"...).
 *
 *  - ministerio_funcao: funções do ministério (Louvor: Vocal, Bateria...; Mídia: Story, Fotos...).
 *      chave = identificador fixo gravado na escala (detalhes.funcao). Renomear a função não muda a chave.
 *      vagas = quantas pessoas por evento (null = sem limite). ativo = false: função arquivada
 *      (some das escalas novas, mas o nome continua aparecendo nas escalas antigas).
 *  - ministerio_campo: informações extras que a liderança preenche ao escalar (Louvor: Músicas, Tom).
 *      tipo: texto | texto_longo | lista (opcoes = lista de textos).
 *  - escala_area_funcao: ajuste de UM evento — esconder uma função ou mudar as vagas só ali.
 *
 * Dados: cada ministério existente recebe as funções e campos que o código antigo mostrava para ele,
 * e as atribuições antigas passam a gravar a função em detalhes.funcao (antes, no Louvor, era "instrumento").
 * @param { import("knex").Knex } knex
 */

// ---- Configuração antiga (cópia congelada do que estava no código, só para converter os dados) ----

/** Funções que apareciam como colunas na escala, com as vagas que valiam */
const FUNCOES_ANTIGAS = [
  {
    chaves: ["louvor", "música", "musica", "worship"],
    funcoes: [
      ["vocal", "Vocal", 4],
      ["violao", "Violão", 2],
      ["guitarra", "Guitarra", 2],
      ["baixo", "Baixo", 1],
      ["teclado", "Teclado", 2],
      ["bateria", "Bateria", 1],
    ],
  },
  {
    chaves: ["som", "áudio", "audio"],
    funcoes: [
      ["mesa", "Mesa de som", null],
      ["operador_som", "Operador de som", null],
      ["transmissao", "Transmissão", null],
      ["projecao", "Projeção", null],
    ],
  },
  {
    chaves: ["recep", "acolhida", "portaria", "volunt"],
    funcoes: [
      ["portaria", "Portaria", null],
      ["boas_vindas", "Boas-vindas", null],
      ["cadastro", "Cadastro", null],
      ["coordenacao", "Coordenação", null],
    ],
  },
];

/** Nomes conhecidos de funções que podem ter sido usadas nas escalas antigas */
const NOMES_FUNCAO = {
  vocal: "Vocal", violao: "Violão", guitarra: "Guitarra", baixo: "Baixo", teclado: "Teclado", piano: "Piano",
  bateria: "Bateria", percussao: "Percussão", violino: "Violino", violoncelo: "Violoncelo", saxofone: "Saxofone",
  trompete: "Trompete", outro: "Outro", operador_som: "Operador de som", projecao: "Projeção",
  transmissao: "Transmissão", mesa: "Mesa de som", portaria: "Portaria", boas_vindas: "Boas-vindas",
  cadastro: "Cadastro", coordenacao: "Coordenação", slides: "Slides", videos: "Vídeos", graficos: "Gráficos / letras",
  cafe: "Café", lanche: "Lanche", jantar: "Jantar", louvor: "Louvor", conducao: "Condução", ensino: "Ensino / Palavra",
  dinamica: "Dinâmica", recepcao: "Recepção", testemunho: "Testemunho", motorista: "Motorista",
  coordenador: "Coordenador de caronas", rota: "Rota específica", limpeza: "Limpeza", arrumacao: "Arrumação",
  reparos: "Reparos", organizacao: "Organização", santa_ceia: "Santa Ceia", coleta: "Coleta / Ofertas",
  comunhao: "Comunhão", ordem: "Ordem / Segurança", distribuicao: "Distribuição de alimentos",
  vestuario: "Vestuário / roupas", cesta: "Cesta básica", evangelismo: "Evangelismo",
};

/**
 * Campos extras do formulário de escala (o primeiro grupo cujo nome bate vale, como antes).
 * [chave, rótulo, tipo, opções {valorAntigo: rótulo}]
 */
const CAMPOS_ANTIGOS = [
  { chaves: ["louvor", "música", "worship", "ministério de louvor"], campos: [["musicas", "Músicas do evento", "texto_longo"], ["tom", "Tom das músicas", "texto"]] },
  { chaves: ["som", "áudio", "audio"], campos: [["equipamentos", "Equipamentos / Setup", "texto_longo"]] },
  { chaves: ["recepção", "recepcao", "acolhida", "portaria", "voluntários", "voluntarios"], campos: [] },
  {
    chaves: ["intercessão", "intercessao", "oração", "oracao"],
    campos: [
      ["horario", "Horário de oração", "texto"],
      ["tipo", "Tipo", "lista", { pre_culto: "Pré-culto", durante: "Durante o culto", pos_culto: "Pós-culto", vigilia: "Vigília", outro: "Outro" }],
    ],
  },
  {
    chaves: ["infantil", "crianças", "criancas", "kids", "minikids"],
    campos: [
      ["faixa_etaria", "Faixa etária", "lista", { "0_3": "0 a 3 anos", "4_6": "4 a 6 anos", "7_9": "7 a 9 anos", "10_12": "10 a 12 anos", todas: "Todas as idades" }],
      ["atividades", "Atividades planejadas", "texto_longo"],
      ["materiais", "Materiais necessários", "texto_longo"],
    ],
  },
  { chaves: ["mídia", "midia", "projeção", "projecao", "multimídia"], campos: [["arquivos", "Arquivos / Links", "texto_longo"]] },
  { chaves: ["liturgia", "condução", "conducao"], campos: [["partes", "Partes do culto que conduz", "texto_longo"], ["textos", "Textos / Leituras", "texto_longo"]] },
  { chaves: ["diaconia", "diácono", "diacono", "serviço", "servico"], campos: [] },
  { chaves: ["hospitalidade", "café", "cafe", "lanche", "alimentação"], campos: [["itens", "Itens a providenciar", "texto_longo"]] },
  { chaves: ["ensino", "pregação", "pregacao", "palavra"], campos: [["tema", "Tema / Texto base", "texto"], ["duracao", "Duração estimada", "texto"], ["recurso", "Recursos (slides, vídeo)", "texto_longo"]] },
  {
    chaves: ["adolescentes", "teen", "teenager"],
    campos: [
      ["faixa_etaria", "Faixa etária", "lista", { "11_13": "11 a 13 anos", "14_15": "14 a 15 anos", "16_17": "16 a 17 anos", todas: "Todas as idades" }],
      ["atividades", "Atividades planejadas", "texto_longo"],
      ["tema", "Tema / Estudo", "texto"],
    ],
  },
  { chaves: ["juventude", "jovens", "young"], campos: [["tema", "Tema / Estudo", "texto"]] },
  { chaves: ["social", "ação social", "acão social", "assistência", "assistencia"], campos: [["local", "Local / Ponto de encontro", "texto"], ["itens", "Itens a levar", "texto_longo"]] },
  {
    chaves: ["visitação", "visita"],
    campos: [
      ["tipo", "Tipo de visita", "lista", { hospitalar: "Hospitalar", domiciliar: "Domiciliar", acolhida: "Acolhida / novo convertido", enfermos: "Enfermos", outro: "Outro" }],
      ["endereco", "Endereço / Referência", "texto"],
      ["horario", "Horário", "texto"],
    ],
  },
  { chaves: ["casais", "casal", "família", "familia"], campos: [["tema", "Tema do encontro", "texto"]] },
  { chaves: ["transporte", "carona", "motorista"], campos: [["rota", "Rota / Bairros", "texto"], ["vagas", "Vagas no veículo", "texto"]] },
  { chaves: ["manutenção", "manutencao", "zeladoria", "limpeza"], campos: [["setor", "Setor / Área", "texto"]] },
];

const norm = (s) => String(s || "").toLowerCase().trim();
/** A palavra-chave precisa começar uma palavra do nome ("Decoração" não é "oração") */
const temPalavra = (nome, chave) => ` ${norm(nome).replace(/[/,()-]+/g, " ")}`.includes(` ${chave}`);
const achar = (lista, nome) => lista.find((g) => g.chaves.some((c) => temPalavra(nome, c))) || null;

function lerJson(t) {
  if (!t) return null;
  if (typeof t === "object") return t;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

function rotuloDeChave(chave) {
  const t = String(chave || "").replace(/[_-]+/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "Função";
}

exports.up = async (knex) => {
  await knex.schema.createTable("ministerio_funcao", (t) => {
    t.increments("id_ministerio_funcao").primary();
    t.integer("id_ministerio").unsigned().notNullable().references("ministerio.id_ministerio").onDelete("CASCADE");
    t.string("chave", 60).notNullable();
    t.string("nome", 80).notNullable();
    t.integer("vagas").unsigned().nullable();
    t.integer("ordem").notNullable().defaultTo(0);
    t.boolean("ativo").notNullable().defaultTo(true);
    t.unique(["id_ministerio", "chave"]);
  });

  await knex.schema.createTable("ministerio_campo", (t) => {
    t.increments("id_ministerio_campo").primary();
    t.integer("id_ministerio").unsigned().notNullable().references("ministerio.id_ministerio").onDelete("CASCADE");
    t.string("chave", 60).notNullable();
    t.string("rotulo", 80).notNullable();
    t.string("tipo", 20).notNullable().defaultTo("texto");
    t.text("opcoes").nullable();
    t.integer("ordem").notNullable().defaultTo(0);
    t.boolean("ativo").notNullable().defaultTo(true);
    t.unique(["id_ministerio", "chave"]);
  });

  await knex.schema.createTable("escala_area_funcao", (t) => {
    t.increments("id_escala_area_funcao").primary();
    t.integer("id_escala_area").unsigned().notNullable().references("escala_area.id_escala_area").onDelete("CASCADE");
    t.integer("id_ministerio_funcao").unsigned().notNullable()
      .references("ministerio_funcao.id_ministerio_funcao").onDelete("CASCADE");
    t.integer("vagas").unsigned().nullable();
    t.boolean("oculta").notNullable().defaultTo(false);
    t.unique(["id_escala_area", "id_ministerio_funcao"]);
  });

  // ---- Converte os dados ----
  const ministerios = await knex("ministerio").select("id_ministerio", "nome");
  const atribuicoes = await knex("escala_atribuicao as t")
    .join("escala_area as a", "a.id_escala_area", "t.id_escala_area")
    .select("t.id_escala_atribuicao", "t.detalhes", "a.id_ministerio", "a.nome as area_nome");

  for (const m of ministerios) {
    const grupoFuncoes = achar(FUNCOES_ANTIGAS, m.nome);
    const grupoCampos = achar(CAMPOS_ANTIGOS, m.nome);
    const daqui = atribuicoes.filter(
      (a) => (a.id_ministerio != null ? Number(a.id_ministerio) === Number(m.id_ministerio) : norm(a.area_nome) === norm(m.nome))
    );

    // Funções: as que eram colunas + as que já foram usadas em alguma escala deste ministério
    const funcoes = (grupoFuncoes?.funcoes || []).map(([chave, nome, vagas]) => ({ chave, nome, vagas }));
    for (const a of daqui) {
      const d = lerJson(a.detalhes) || {};
      const chave = d.instrumento || d.funcao;
      if (chave && !funcoes.some((f) => f.chave === String(chave))) {
        funcoes.push({ chave: String(chave), nome: NOMES_FUNCAO[chave] || rotuloDeChave(chave), vagas: null });
      }
    }
    if (funcoes.length) {
      await knex("ministerio_funcao").insert(
        funcoes.map((f, i) => ({
          id_ministerio: m.id_ministerio, chave: f.chave.slice(0, 60), nome: f.nome.slice(0, 80), vagas: f.vagas, ordem: i + 1,
        }))
      );
    }

    const campos = grupoCampos?.campos || [];
    if (campos.length) {
      await knex("ministerio_campo").insert(
        campos.map(([chave, rotulo, tipo, opcoes], i) => ({
          id_ministerio: m.id_ministerio, chave, rotulo, tipo,
          opcoes: opcoes ? JSON.stringify(Object.values(opcoes)) : null, ordem: i + 1,
        }))
      );
    }

    // Atribuições: função em detalhes.funcao; listas guardam o texto da opção (não o código antigo)
    for (const a of daqui) {
      const d = lerJson(a.detalhes);
      if (!d) continue;
      const novo = { ...d };
      if (novo.instrumento != null) {
        novo.funcao = novo.instrumento;
        delete novo.instrumento;
      }
      for (const [chave, , tipo, opcoes] of campos) {
        if (tipo === "lista" && opcoes && novo[chave] != null && opcoes[novo[chave]]) novo[chave] = opcoes[novo[chave]];
      }
      if (JSON.stringify(novo) !== JSON.stringify(d)) {
        await knex("escala_atribuicao").where("id_escala_atribuicao", a.id_escala_atribuicao).update({ detalhes: JSON.stringify(novo) });
      }
    }
  }
};

exports.down = async (knex) => {
  // Volta a função do Louvor para "instrumento" (como o código antigo lia)
  const atribuicoes = await knex("escala_atribuicao as t")
    .join("escala_area as a", "a.id_escala_area", "t.id_escala_area")
    .select("t.id_escala_atribuicao", "t.detalhes", "a.nome as area_nome");
  for (const a of atribuicoes) {
    const d = lerJson(a.detalhes);
    if (!d || d.funcao == null || !achar([FUNCOES_ANTIGAS[0]], a.area_nome)) continue;
    const novo = { ...d, instrumento: d.funcao };
    delete novo.funcao;
    await knex("escala_atribuicao").where("id_escala_atribuicao", a.id_escala_atribuicao).update({ detalhes: JSON.stringify(novo) });
  }
  await knex.schema.dropTableIfExists("escala_area_funcao");
  await knex.schema.dropTableIfExists("ministerio_campo");
  await knex.schema.dropTableIfExists("ministerio_funcao");
};
