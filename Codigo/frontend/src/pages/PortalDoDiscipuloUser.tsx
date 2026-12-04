import React from "react";
import { useAuth } from "../hooks/useAuth";
import PortalInicio, { type GrupoPortal } from "../components/portal/PortalInicio";
import InicioPersonalizado from "../components/portal/InicioPersonalizado";

const PortalDoDiscipuloUser: React.FC = () => {
  const { isLiderCelula, isLiderMinisterio } = useAuth();

  const grupos: GrupoPortal[] = [
    {
      titulo: "Na Casa",
      resumo: "O dia a dia da igreja: onde você serve e a palavra do dia.",
      atalhos: [
        {
          to: "/usuario/escala",
          titulo: "Escala",
          descricao: isLiderMinisterio ? "Monte a escala e veja onde você serve" : "Onde você serve e quem serve junto",
          icone: "calendario",
        },
        ...(isLiderMinisterio
          ? [{ to: "/usuario/ministerios", titulo: "Meus ministérios", descricao: "Funções, vagas e equipe na escala", icone: "igreja" as const }]
          : []),
        { to: "/usuario/fala-ai", titulo: "Fala Aí, Discípulo", descricao: "Palavra do dia e comentários", icone: "conversa" },
        { to: "/usuario/staff", titulo: "Staff e Estrutura", descricao: "Quem serve em cada área", icone: "coordenacao" },
      ],
    },
    ...(isLiderCelula
      ? [
          {
            titulo: "Secretaria das Células",
            resumo: "Para quem lidera uma célula.",
            atalhos: [
              { to: "/usuario/licoes", titulo: "Lições", descricao: "Material para os encontros", icone: "livro" as const },
              { to: "/usuario/formularios", titulo: "Formulários", descricao: "Relatórios e acompanhamento", icone: "lista" as const },
            ],
          },
        ]
      : []),
    {
      titulo: "Escola de Discípulos",
      resumo: "Sua formação na Casa, módulo por módulo.",
      atalhos: [{ to: "/usuario/modulos", titulo: "Minha trilha", descricao: "Seus módulos, aulas e progresso", icone: "formatura" }],
    },
  ];

  return (
    <PortalInicio
      area="Área do discípulo"
      descricao="Seu espaço de formação, comunhão e crescimento na Casa."
      grupos={grupos}
      antesDosGrupos={<InicioPersonalizado />}
    />
  );
};

export default PortalDoDiscipuloUser;
