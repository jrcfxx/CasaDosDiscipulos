import EscalaRepository from "../repository/EscalaRepository.js";
import MinisterioModel from "../models/MinisterioModel.js";
import knex from "../database/index.js";
import EstruturaMinisterioService from "./EstruturaMinisterioService.js";
import { chaveSlotDeDetalhes, rotuloDeChave, SLOT_GERAL } from "../utils/escalaUnificada.js";

function lerDetalhes(d) {
  if (!d) return null;
  if (typeof d === "object") return d;
  try {
    return JSON.parse(d);
  } catch {
    return null;
  }
}

/** "Louvor (Vocal)" — ou só "Louvor" quando não há função definida */
function areaComFuncao(areaNome, chave, nomeFuncao = null) {
  const nome = areaNome || "esta área";
  return chave && chave !== SLOT_GERAL ? `${nome} (${nomeFuncao || rotuloDeChave(chave)})` : nome;
}

/**
 * Validações de conflito e regras de negócio da Escala
 */
class ValidadorEscala {
  /**
   * Executa todas as validações relevantes.
   * @returns {Promise<{ valido: boolean, conflitos: Array }>}
   */
  async validarTodosConflitos({
    idUsuario,
    idArea,
    areaNome,
    idEvento,
    dataHora,
    dataHoraFim,
    detalhes = null,
    idAtribuicaoExcluir = null,
    excluirMesmoEventoDoOverlap = false,
    idMinisterioDestino = null,
  }) {
    const conflitos = [];

    // O próprio evento fica de fora do choque de horário: estar nele duas vezes é tratado em
    // validarConflitoMesmoEvento (antes a mesma situação aparecia em duas mensagens repetidas).
    void excluirMesmoEventoDoOverlap;
    const duploEvento = await this.validarConflitoDuploEvento(
      idUsuario,
      dataHora,
      dataHoraFim,
      idEvento,
      idAtribuicaoExcluir
    );
    if (!duploEvento.valido) conflitos.push(duploEvento);

    const duploArea = await this.validarConflitoMesmoEvento(
      idUsuario,
      idEvento,
      idAtribuicaoExcluir,
      idMinisterioDestino,
      idArea,
      { areaNome, detalhes }
    );
    if (!duploArea.valido) conflitos.push(duploArea);

    const participa = await this.validarParticipacaoMinisterio(idUsuario, idMinisterioDestino);
    if (!participa.valido) conflitos.push(participa);

    if (detalhes && idArea) {
      // Funções e campos que o ministério configurou, com os ajustes deste evento
      const areaBruta = await EscalaRepository.buscarAreaPorId(idArea);
      const [area] = areaBruta ? await EstruturaMinisterioService.anexarAsAreas([areaBruta]) : [null];
      if (area) {
        const habilidade = await this.validarHabilidadeUsuario(area, lerDetalhes(detalhes), idAtribuicaoExcluir);
        if (!habilidade.valido) conflitos.push(habilidade);

        const limite = await this.validarLimiteInstrumento(area, lerDetalhes(detalhes), idAtribuicaoExcluir);
        if (!limite.valido) conflitos.push(limite);
      }
    }

    // Disponibilidade/skill: domínio ainda não existe
    conflitos.push({
      tipo: "disponibilidade",
      valido: true,
      mensagem: "Validação de disponibilidade não configurada no sistema",
      skip: true,
    });

    const reais = conflitos.filter((c) => !c.skip && c.valido === false);
    return {
      valido: reais.length === 0,
      conflitos: conflitos.filter((c) => !c.skip || c.valido === false),
    };
  }

  async validarConflitoDuploEvento(
    idUsuario,
    dataHora,
    dataHoraFim,
    idEventoExcluir = null,
    idAtribuicaoExcluir = null
  ) {
    const conflito = await EscalaRepository.buscarConflitoHorario(
      idUsuario,
      dataHora,
      dataHoraFim,
      { idEventoExcluir, idAtribuicaoExcluir }
    );
    if (conflito) {
      return {
        tipo: "duplo_evento",
        valido: false,
        mensagem: `Já escalado em ${conflito.area_nome} no mesmo horário (${conflito.evento_titulo}).`,
        sugestao: "Escolha outro horário ou remova a atribuição conflitante.",
        detalhe: conflito,
      };
    }
    return { tipo: "duplo_evento", valido: true, mensagem: "Sem conflito de horário" };
  }

  /**
   * Mesma pessoa duas vezes no mesmo evento:
   * - na MESMA função da mesma área (vocal e vocal): "mesma_funcao", nunca permitido;
   * - em outra função do mesmo ministério (guitarra e vocal no Louvor): "mesma_area", exceção confirmável;
   * - em ministérios diferentes sem paralelismo: "duplo_instrumento", exceção confirmável.
   */
  async validarConflitoMesmoEvento(
    idUsuario,
    idEvento,
    idAtribuicaoExcluir = null,
    idMinisterioDestino = null,
    idAreaDestino = null,
    { areaNome = null, detalhes = null } = {}
  ) {
    const existentes = await EscalaRepository.listarEscalasUsuarioNoEvento(
      idUsuario,
      idEvento,
      idAtribuicaoExcluir
    );
    if (!existentes.length) {
      return { tipo: "duplo_instrumento", valido: true, mensagem: "Sem conflito no evento" };
    }

    const destino = idMinisterioDestino != null ? Number(idMinisterioDestino) : null;
    const areaDestino = idAreaDestino != null ? Number(idAreaDestino) : null;
    const bloqueantes = [];

    const mesmaArea = existentes.filter((e) => {
      const origem = e.id_ministerio != null ? Number(e.id_ministerio) : null;
      return (areaDestino && Number(e.id_escala_area) === areaDestino) || (origem && destino && origem === destino);
    });
    if (mesmaArea.length) {
      const chaveDestino = chaveSlotDeDetalhes(lerDetalhes(detalhes));
      const estruturas = await EstruturaMinisterioService.porMinisterios(mesmaArea.map((e) => e.id_ministerio));
      const comFuncao = mesmaArea.map((e) => {
        const chave = chaveSlotDeDetalhes(lerDetalhes(e.detalhes));
        const f = estruturas.get(Number(e.id_ministerio))?.funcoes.find((x) => x.chave === chave);
        return { ...e, chave, nomeFuncao: f?.nome || null };
      });
      const mesmaFuncao = comFuncao.find(
        (e) => areaDestino && Number(e.id_escala_area) === areaDestino && e.chave === chaveDestino
      );
      if (mesmaFuncao) {
        return {
          tipo: "mesma_funcao",
          valido: false,
          mensagem: `Esta pessoa já está escalada em ${areaComFuncao(mesmaFuncao.area_nome, mesmaFuncao.chave, mesmaFuncao.nomeFuncao)} neste evento.`,
          sugestao: "Escolha outra função ou outra pessoa.",
          detalhe: mesmaFuncao,
        };
      }
      const onde = comFuncao.map((e) => areaComFuncao(e.area_nome, e.chave, e.nomeFuncao)).join(", ");
      return {
        tipo: "mesma_area",
        valido: false,
        mensagem: `Esta pessoa já está escalada em ${onde} neste evento.`,
        sugestao: "Confirme se ela vai mesmo fazer mais de uma função.",
        detalhe: comFuncao[0],
      };
    }

    for (const existente of existentes) {
      const origem = existente.id_ministerio != null ? Number(existente.id_ministerio) : null;

      // Sem ministério vinculado → mantém bloqueio estrito
      if (!destino || !origem) {
        bloqueantes.push(existente);
        continue;
      }

      // Mesmo ministério em áreas distintas ainda é conflito
      if (origem === destino) {
        bloqueantes.push(existente);
        continue;
      }

      const permitido = await MinisterioModel.permiteParalelismo(origem, destino);
      if (!permitido) bloqueantes.push(existente);
    }

    if (bloqueantes.length) {
      const nomes = [...new Set(bloqueantes.map((b) => b.area_nome).filter(Boolean))];
      return {
        tipo: "duplo_instrumento",
        valido: false,
        mensagem: `Já escalado neste evento em ${nomes.join(", ")}.`,
        sugestao:
          "Remova a atribuição atual, escolha outra pessoa ou configure paralelismo entre os ministérios.",
        detalhe: bloqueantes[0],
      };
    }

    return {
      tipo: "duplo_instrumento",
      valido: true,
      mensagem: "Paralelismo de ministérios permitido",
    };
  }

  /** A pessoa participa (ou lidera) o ministério da área? Área sem ministério não restringe. */
  async validarParticipacaoMinisterio(idUsuario, idMinisterio) {
    if (!idMinisterio || !idUsuario) {
      return { tipo: "fora_do_ministerio", valido: true, mensagem: "Sem restrição", skip: true };
    }
    const participa = await EscalaRepository.usuarioParticipaDoMinisterio(idUsuario, idMinisterio);
    if (participa) return { tipo: "fora_do_ministerio", valido: true, mensagem: "Participa do ministério" };
    return {
      tipo: "fora_do_ministerio",
      valido: false,
      mensagem: "Esta pessoa não participa deste ministério.",
      sugestao: "Inclua a pessoa no ministério (Gerenciar Usuários) ou confirme a exceção.",
    };
  }

  /**
   * A função e as listas preenchidas existem no ministério? Uma função arquivada/escondida só vale
   * para quem já estava nela (editar a observação de uma escala antiga não pode falhar).
   */
  async validarHabilidadeUsuario(area, detalhes, idAtribuicaoExcluir = null) {
    const d = detalhes || {};
    const chave = chaveSlotDeDetalhes(d);
    if (chave !== SLOT_GERAL && !(area.funcoes || []).some((f) => f.chave === chave)) {
      let jaEstava = false;
      if (idAtribuicaoExcluir) {
        const atual = await knex("escala_atribuicao").where("id_escala_atribuicao", idAtribuicaoExcluir).first("detalhes", "id_escala_area");
        jaEstava = Number(atual?.id_escala_area) === Number(area.id_escala_area) && chaveSlotDeDetalhes(lerDetalhes(atual?.detalhes)) === chave;
      }
      if (!jaEstava) {
        const nomes = (area.funcoes || []).map((f) => f.nome);
        return {
          tipo: "habilidade",
          valido: false,
          mensagem: `A função escolhida não existe em ${area.nome} neste evento.`,
          sugestao: nomes.length ? `Use uma destas: ${nomes.join(", ")}.` : "Este ministério não tem funções: deixe sem função.",
        };
      }
    }
    for (const campo of area.campos || []) {
      if (campo.tipo !== "lista") continue;
      const valor = d[campo.chave];
      if (valor != null && valor !== "" && !campo.opcoes.includes(String(valor))) {
        return {
          tipo: "habilidade",
          valido: false,
          mensagem: `"${valor}" não é uma opção de ${campo.rotulo}.`,
          sugestao: `Use uma das opções: ${campo.opcoes.join(", ")}.`,
        };
      }
    }
    return { tipo: "habilidade", valido: true, mensagem: "Função válida" };
  }

  /** Vagas da função NAQUELE evento (padrão do ministério ou o ajuste do evento) */
  async validarLimiteInstrumento(area, detalhes, idAtribuicaoExcluir = null) {
    const chave = chaveSlotDeDetalhes(detalhes);
    const funcao = (area.funcoes || []).find((f) => f.chave === chave);
    if (!funcao || funcao.vagas == null) {
      return { tipo: "limite", valido: true, mensagem: "Função sem limite", skip: true };
    }
    const atual = await EscalaRepository.contarPorFuncaoNaArea(area.id_escala_area, "funcao", chave, idAtribuicaoExcluir);
    if (atual >= funcao.vagas) {
      return {
        tipo: "limite",
        valido: false,
        mensagem: `${funcao.nome} já está com as vagas preenchidas (${atual}/${funcao.vagas}).`,
        sugestao: "Escolha outra função, tire alguém da escala ou aumente as vagas deste evento.",
        limite: funcao.vagas,
        atual,
      };
    }
    return { tipo: "limite", valido: true, mensagem: "Dentro do limite", limite: funcao.vagas, atual };
  }
}

export default new ValidadorEscala();
