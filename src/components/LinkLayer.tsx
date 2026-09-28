import React, { useEffect, useReducer, useRef } from "react";
import { TaskLink } from "@/src/types";
import { otherEndOf, touches } from "@/src/lib/links";

/**
 * As linhas entre cartões ligados, desenhadas por cima do quadro.
 *
 * SÓ APARECEM QUANDO SÃO PEDIDAS: com o rato em cima de um cartão, ou enquanto
 * se está a fazer uma ligação. Um quadro com todas as linhas sempre visíveis
 * fica uma teia de aranha e deixa de se ler — foi o pedido explícito, e é
 * também o que torna isto barato, porque não há geometria a calcular enquanto
 * ninguém está a olhar.
 *
 * O SVG é `fixed` e cobre o ecrã inteiro, e as coordenadas são as do viewport
 * (`getBoundingClientRect`) sem conversão nenhuma. É o que evita a aritmética
 * de scroll: este quadro rola na horizontal, cada coluna rola na vertical por
 * sua conta, e converter para o espaço de um contentor com dois eixos de
 * deslocamento aninhados era garantia de linhas fora do sítio. Aqui basta
 * recalcular quando algo rola.
 */

export interface LinkLayerProps {
  /** Os nós dos cartões, para lhes medir a posição. */
  cards: React.MutableRefObject<Map<string, HTMLElement>>;
  links: TaskLink[];
  /** A tarefa sob o rato: mostra todas as ligações dela. */
  activeId: string | null;
  /** A tarefa de onde parte a ligação a ser criada; a linha segue o rato. */
  linkingFrom: string | null;
}

type Point = { x: number; y: number };
/** O rectângulo de um cartão, ou um ponto (o rato) tratado como rectângulo de
 *  lado zero — assim a mesma geometria serve para os dois casos. */
type Box = { left: number; right: number; top: number; bottom: number };

const centre = (b: Box): Point => ({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 });

/**
 * De que BORDA sai a linha, e para que lado aponta ao sair.
 *
 * Saía do centro dos cartões numa primeira versão, e o resultado era uma recta
 * enviesada a nascer algures debaixo do texto. As linhas de um canvas saem
 * perpendiculares à borda mais virada para o destino — é isso que as faz
 * parecer que ligam duas caixas em vez de as atravessar.
 *
 * O eixo escolhe-se pela distância dominante: se os cartões estão mais
 * afastados na horizontal, usam-se os lados; se na vertical, o topo e a base.
 */
const anchor = (from: Box, to: Box): { p: Point; dir: Point } => {
  const a = centre(from);
  const b = centre(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { p: { x: from.right, y: a.y }, dir: { x: 1, y: 0 } }
      : { p: { x: from.left, y: a.y }, dir: { x: -1, y: 0 } };
  }
  return dy >= 0
    ? { p: { x: a.x, y: from.bottom }, dir: { x: 0, y: 1 } }
    : { p: { x: a.x, y: from.top }, dir: { x: 0, y: -1 } };
};

/**
 * Uma cúbica com as tangentes perpendiculares às duas bordas.
 *
 * O `pull` é o quanto a curva se afasta antes de virar. Proporcional à
 * distância para dois cartões longe darem uma curva ampla, mas com chão e
 * tecto: sem o chão, dois cartões encostados davam um cotovelo em bico; sem o
 * tecto, dois cartões nos extremos do quadro davam um arco que saía do ecrã.
 */
const curve = (from: Box, to: Box): string => {
  const a = anchor(from, to);
  const b = anchor(to, from);
  const dist = Math.hypot(b.p.x - a.p.x, b.p.y - a.p.y);
  const pull = Math.min(Math.max(dist * 0.45, 28), 160);
  const c1 = { x: a.p.x + a.dir.x * pull, y: a.p.y + a.dir.y * pull };
  const c2 = { x: b.p.x + b.dir.x * pull, y: b.p.y + b.dir.y * pull };
  return `M ${a.p.x} ${a.p.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.p.x} ${b.p.y}`;
};

export const LinkLayer: React.FC<LinkLayerProps> = ({ cards, links, activeId, linkingFrom }) => {
  const [, force] = useReducer((n: number) => n + 1, 0);
  const pointer = useRef<Point>({ x: 0, y: 0 });
  const active = linkingFrom ?? activeId;

  useEffect(() => {
    if (!active) return;
    const onMove = (e: MouseEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
      force();
    };
    const onShift = () => force();
    if (linkingFrom) window.addEventListener("mousemove", onMove);
    // `true` para apanhar o scroll das colunas, que não borbulha até à janela.
    window.addEventListener("scroll", onShift, true);
    window.addEventListener("resize", onShift);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("scroll", onShift, true);
      window.removeEventListener("resize", onShift);
    };
  }, [active, linkingFrom]);

  if (!active) return null;

  /**
   * O rectângulo do cartão, cortado por tudo o que o esconde.
   *
   * Um cartão rolado para fora da sua coluna NÃO perde as coordenadas: o
   * `getBoundingClientRect` continua a devolver um rectângulo válido, muitas
   * vezes ainda dentro do ecrã, num sítio onde não está desenhado nada. Testar
   * só por `0×0` deixava-o passar, e a linha ia ter com um cartão invisível —
   * era o traço a atravessar o ecrã sem razão aparente.
   *
   * Por isso o rectângulo é intersectado com o de cada antepassado que corta
   * (as colunas rolam na vertical, o quadro na horizontal) e por fim com a
   * janela. Se sobrar alguma coisa, a linha acaba na parte VISÍVEL do cartão —
   * ou seja, à beira da coluna, a apontar na direcção certa. Se não sobrar
   * nada, não há linha: o cartão não está ali para ser ligado a nada.
   */
  const boxOf = (id: string): Box | null => {
    const el = cards.current.get(id);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;

    let box: Box = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    const clip = (o: { left: number; right: number; top: number; bottom: number }) => {
      box = {
        left: Math.max(box.left, o.left),
        right: Math.min(box.right, o.right),
        top: Math.max(box.top, o.top),
        bottom: Math.min(box.bottom, o.bottom),
      };
      return box.right > box.left && box.bottom > box.top;
    };

    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (!/auto|scroll|hidden/.test(s.overflowX + s.overflowY)) continue;
      if (!clip(p.getBoundingClientRect())) return null;
    }
    if (!clip({ left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight })) return null;
    return box;
  };

  /** O rato como caixa de lado zero, para a curva sair dele como sairia de um
   *  cartão — sem isto, a linha que segue o rato tinha outra forma que a final. */
  const pointBox = (p: Point): Box => ({ left: p.x, right: p.x, top: p.y, bottom: p.y });

  const paths: { key: string; d: string; dashed?: boolean }[] = [];

  if (linkingFrom) {
    const from = boxOf(linkingFrom);
    if (from) paths.push({ key: "pointer", d: curve(from, pointBox(pointer.current)), dashed: true });
  } else if (activeId) {
    const from = boxOf(activeId);
    if (from) {
      for (const link of links) {
        if (!touches(link, activeId)) continue;
        const to = boxOf(otherEndOf(link, activeId));
        if (to) paths.push({ key: link.id, d: curve(from, to) });
      }
    }
  }

  if (paths.length === 0) return null;

  return (
    <svg
      aria-hidden
      // Sem `overflow-visible`: o SVG corta no limite do ecrã. É a segunda
      // rede — mesmo que um cálculo saia errado, nenhum traço passa daqui.
      className="pointer-events-none fixed inset-0 z-30 h-full w-full"
    >
      {paths.map(({ key, d, dashed }) => (
        <g key={key}>
          {/* Dois traços sobrepostos: um claro e grosso por baixo, para a linha
              se ver por cima de um cartão branco tanto como do fundo cinzento,
              e o azul fino por cima. Sem o halo, a linha desaparecia ao passar
              por cima de outro cartão. */}
          <path d={d} fill="none" stroke="white" strokeWidth={5} strokeLinecap="round" className="dark:stroke-slate-900" />
          <path
            d={d}
            fill="none"
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray={dashed ? "5 4" : undefined}
            className="stroke-blue-500 dark:stroke-blue-400"
          />
        </g>
      ))}
    </svg>
  );
};
