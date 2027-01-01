# Other people's work in TakenBy

TakenBy itself is under the MIT licence, see `LICENSE`.

## Fonts, in `web/fonts`

- Archivo, SIL Open Font License 1.1, full text in `web/fonts/OFL-archivo.txt`
- IBM Plex Sans and IBM Plex Mono, SIL Open Font License 1.1, full text in `web/fonts/OFL-ibm-plex.txt`

## Texts

- Wikipedia, https://en.wikipedia.org/, by the authors of its articles, CC BY-SA 4.0:
  https://creativecommons.org/licenses/by-sa/4.0/
  These files hold text from it, cut to what we use, and name the articles:
  - in `tests/fixtures`: `answers.json`, `entry-search.json`, `font-visit.json`, `kinds.json`,
    `known-holders.json`, `meanings.json` and `other-titles.json`
  - in `runs`, only the short descriptions of articles: `caused-failure.json`, `one-kind.json`, `other-kind.json`,
    `saved-comparison.json` and `saved-run.json`
- UK Companies House, https://find-and-update.company-information.service.gov.uk/, is the source of the register pages in
  `tests/fixtures/register.json` and of the files in `tests/fixtures/real` whose names begin with `uk-`. The pages say
  "Crown copyright". In `cascadia-both-registers.json` beside them stands what we read from one such page.

## Packages the server uses

Not copied into this repository: `npm ci` fetches them, each with its own licence text.

### BSD-2-Clause (2)

entities 9.0.0, json-schema-typed 8.0.2

### BSD-3-Clause (2)

fast-uri 3.1.9, qs 6.17.2

### ISC (7)

inherits 2.0.4, isexe 2.0.0, once 1.4.0, setprototypeof 1.2.0, which 2.0.2, wrappy 1.0.2, zod-to-json-schema 3.25.2

### MIT (90)

@hono/node-server 2.2.0, @modelcontextprotocol/sdk 1.32.3, @redis/client 6.4.0, accepts 2.0.0, ajv 8.21.0, ajv-formats 3.0.1, async-function 1.0.0, async-generator-function 1.0.0, body-parser 2.4.0, bytes 3.1.2, call-bind-apply-helpers 1.0.2, call-bound 1.0.4, content-disposition 2.0.1, content-type 1.0.5, content-type 2.1.0, cookie 0.7.2, cookie-signature 1.2.2, cors 2.8.6, cross-spawn 7.1.2, debug 4.4.3, depd 2.0.0, dunder-proto 1.0.1, ee-first 1.1.1, encodeurl 2.0.3, es-define-property 1.0.1, es-errors 1.3.0, es-object-atoms 1.1.2, escape-html 1.0.3, etag 1.8.1, eventsource 3.0.7, eventsource-parser 3.1.2, express 5.3.0, express-rate-limit 8.7.6, fast-deep-equal 3.1.5, finalhandler 2.1.1, forwarded 0.2.0, fresh 2.0.0, function-bind 1.1.2, generator-function 2.0.1, get-intrinsic 1.3.2, get-proto 1.0.1, gopd 1.2.0, has-symbols 1.1.0, hasown 2.0.4, hono 4.13.28, http-errors 2.0.1, iconv-lite 0.7.4, ip-address 10.7.8, ipaddr.js 1.9.1, is-promise 4.0.0, jose 6.3.1, json-schema-traverse 1.1.0, math-intrinsics 1.1.0, media-typer 1.1.1, merge-descriptors 2.0.0, mime-db 1.54.0, mime-types 3.0.2, ms 2.1.3, negotiator 1.1.0, object-assign 4.1.1, object-inspect 1.14.0, on-finished 2.4.2, parse5 8.1.1, parseurl 1.3.3, path-key 3.1.1, path-to-regexp 8.4.2, pkce-challenge 5.0.2, proxy-addr 2.0.8, range-parser 1.3.0, raw-body 3.0.2, require-from-string 2.0.2, router 2.3.0, safer-buffer 2.1.2, send 1.2.1, serve-static 2.2.1, shebang-command 2.0.0, shebang-regex 3.0.0, side-channel 1.1.1, side-channel-list 1.0.1, side-channel-map 1.0.1, side-channel-weakmap 1.0.2, statuses 2.0.2, toidentifier 1.0.1, type-is 2.1.0, unpipe 1.0.0, vary 1.1.2, zod 4.6.7

## Packages used only while developing

### Apache-2.0 (22)

@typescript/typescript-aix-ppc64 7.1.2, @typescript/typescript-android-arm64 7.1.2, @typescript/typescript-darwin-arm64 7.1.2, @typescript/typescript-darwin-x64 7.1.2, @typescript/typescript-freebsd-arm64 7.1.2, @typescript/typescript-freebsd-x64 7.1.2, @typescript/typescript-linux-arm 7.1.2, @typescript/typescript-linux-arm64 7.1.2, @typescript/typescript-linux-loong64 7.1.2, @typescript/typescript-linux-mips64el 7.1.2, @typescript/typescript-linux-ppc64 7.1.2, @typescript/typescript-linux-riscv64 7.1.2, @typescript/typescript-linux-s390x 7.1.2, @typescript/typescript-linux-x64 7.1.2, @typescript/typescript-netbsd-arm64 7.1.2, @typescript/typescript-netbsd-x64 7.1.2, @typescript/typescript-openbsd-arm64 7.1.2, @typescript/typescript-openbsd-x64 7.1.2, @typescript/typescript-sunos-x64 7.1.2, @typescript/typescript-win32-arm64 7.1.2, @typescript/typescript-win32-x64 7.1.2, typescript 7.1.2

### MIT (2)

@types/node 22.20.8, undici-types 6.21.0
