# Erô · A luz sob medida (protótipo conceitual)

Protótipo de site premium para cortinas sob medida, feito para apresentação.
Animações com [anime.js](https://animejs.com) 5 e cena 3D em [three.js](https://threejs.org) com física de tecido própria (Verlet).

## Cenas
1. **Abertura**: a página abre como uma cortina de veludo (timeline + stagger por prega).
2. **A luz**: o scroll abre a cortina da sala e a luz entra no piso (onScroll sincronizado).
3. **Manifesto**: palavra por palavra conforme o scroll (splitText).
4. **Tecidos**: amostras surgem em onda a partir do centro; o tecido ondula sob o cursor (filtro SVG).
5. **Pregas**: vista de cima do trilho muda de wave para prega americana e franzida.
8. **Convite**: a cortina fecha e abre de novo sobre a janela, com o botão para a prova virtual.

**Prova virtual** (`#provador`): foto da janela (ou janela de exemplo), ajuste dos 4 cantos,
cortina aplicada em perspectiva, troca de tecido e prega, abertura, resumo enviado ao WhatsApp.

Tudo é ilustrativo: tecidos, sala e janela de exemplo são gerados no navegador.

## Rodar
```
npm install
npm run dev
```
Build estático: `npm run build` (saída em `dist/`).

## Rodada 2: 3D e física de tecido
- `src/three/physcloth.js`: cortina simulada (partículas + restrições), presa pelas argolas no trilho.
  Abrir é deslizar as argolas; o pano vem atrás com peso, balanço, vento do scroll e do cursor.
  No desktop dá para agarrar e puxar o tecido com o mouse; puxar a borda da frente abre ou fecha a cortina.
- `src/three/room.js`: sala com sol entrando pela janela, sombra das pregas no piso, poeira na luz e entardecer no convite.
- `src/three/drape.js`: vitrine de tecidos e pregas com o mesmo pano físico.
- `src/three/clothview.js`: a cortina física aplicada em perspectiva na foto da janela.
- Material de tecido: PBR com sheen, mapa de normal de trama gerado no navegador, oclusão nas dobras e luz atravessando o pano.
- Céus: HDRIs CC0 do Poly Haven via `@pmndrs/assets`. Todo o resto é gerado no código.
