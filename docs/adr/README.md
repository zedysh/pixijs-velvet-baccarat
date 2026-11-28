# Decision records

Short notes on the choices that shape the code: what was decided, what else was considered, and what it costs. Format: [MADR](https://adr.github.io/madr/), trimmed.

| # | Decision |
| --- | --- |
| [1](0001-server-authoritative-engine.md) | A server-authoritative engine, shared by a Node server and a Web Worker |
| [2](0002-imperative-pixi-react-chrome.md) | An imperative PixiJS scene, with React for the HTML chrome only |
| [3](0003-redux-holds-settled-facts.md) | Redux holds settled facts; the scene holds animation |
| [4](0004-money-as-whole-cents.md) | Money as whole cents, stakes in whole units |
| [5](0005-presentation-on-the-table-clock.md) | A hand is presented on the table's clock, not the player's |
| [6](0006-jurisdiction-rules-as-data.md) | Jurisdiction rules are data, and a table that breaks them does not start |
| [7](0007-three-repos-shared-modules.md) | Three repositories with a declared list of shared modules, for now |
| [8](0008-strict-lint-and-types.md) | Strict, type-aware lint; one TypeScript flag deferred |
| [9](0009-bet-spots-are-dom-buttons.md) | Bet spots are DOM buttons, not shapes in the canvas |
| [10](0010-stream-clock-between-data-and-picture.md) | A stream clock between the data and the picture; a rendered still stands in for video |
| [11](0011-sessions-and-resume.md) | Sessions on the server, resumed by id |
| [12](0012-roadmaps-as-pure-functions-in-svg.md) | Roadmaps are pure functions, drawn in SVG |
| [13](0013-rendered-table-code-drawn-cards.md) | A rendered table with exported card places; cards drawn in code |
