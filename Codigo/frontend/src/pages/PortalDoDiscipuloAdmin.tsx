import React from "react";
import PortalInicio, { type GrupoPortal } from "../components/portal/PortalInicio";

const GRUPOS: GrupoPortal[] = [
  {
    titulo: "Na Casa",
    resumo: "Escala dos cultos, palavra do dia e organograma.",
    atalhos: [
      { to: "/usuario/escala", titulo: "Escala", descricao: "Monte a escala e confira cada culto", icone: "calendario" },
      { to: "/usuario/ministerios", titulo: "Ministérios", descricao: "Funções, vagas e equipe que aparecem na escala", icone: "igreja" },
      { to: "/usuario/fala-ai", titulo: "Fala Aí, Discípulo", descricao: "Palavra do dia e comentários", icone: "conversa" },
      { to: "/admin/staff", titulo: "Staff e Estrutura", descricao: "Editar o organograma da Casa", icone: "coordenacao" },
    ],
  },
  {
    titulo: "Secretaria das Células",
    resumo: "Grupos, material dos encontros e relatórios.",
    atalhos: [
      { to: "/admin/celulas", titulo: "Células", descricao: "Grupos, lideranças e endereços", icone: "casa" },
      { to: "/admin/licoes", titulo: "Lições", descricao: "Material para os encontros", icone: "livro" },
      { to: "/admin/formularios", titulo: "Formulários", descricao: "Relatórios e acompanhamento", icone: "lista" },
    ],
  },
  {
    titulo: "Escola de Discípulos",
    resumo: "A trilha de formação e as perguntas de cada módulo.",
    atalhos: [
      { to: "/admin/modulos", titulo: "Módulos", descricao: "Aulas, ordem da trilha e níveis", icone: "formatura" },
      { to: "/admin/quizzes", titulo: "Quizzes", descricao: "Perguntas dos módulos", icone: "concluido" },
    ],
  },
  {
    titulo: "Administração",
    resumo: "O que a Casa publica e quem tem acesso.",
    atalhos: [
      { to: "/admin/eventos", titulo: "Eventos", descricao: "Agenda e destaques do site", icone: "estrela" },
      { to: "/admin/usuarios", titulo: "Usuários", descricao: "Contas, níveis e senhas", icone: "equipe" },
      { to: "/admin/fotos", titulo: "Fotos do site", descricao: "Trocar as fotos das páginas, com prévia", icone: "imagem" },
      { to: "/admin/seguranca", titulo: "Segurança", descricao: "Acessos, aparelhos e bloqueios", icone: "escudo" },
    ],
  },
];

const PortalDoDiscipuloAdmin: React.FC = () => (
  <PortalInicio
    area="Área administrativa"
    descricao="Daqui você cuida de tudo o que a Casa publica e organiza: escala, células, formação e pessoas."
    grupos={GRUPOS}
  />
);

export default PortalDoDiscipuloAdmin;
