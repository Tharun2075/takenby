/**
 * The word lists of the rule in known.ts. They say what is left out, what makes a text unclear, and which nouns may end a
 * kind. No word here leads to a kind, a service or a website: what is read are always the source's own words.
 */
const list = (words: string) => new Set(words.trim().split(/\s+/));

/** They only say when. Years and centuries are read from their form. */
export const WHEN = list("modern contemporary current ancient medieval early late new old recent previous annual monthly weekly daily");
/** They only say where. */
export const WHERE = list(`
  international multinational global worldwide regional national local domestic foreign overseas transnational
  north south east west northern southern eastern western central middle
  european african asian american arab arabic latin nordic scandinavian baltic balkan caribbean oceanian eurasian british
  english scottish welsh irish french german austrian swiss dutch flemish belgian danish swedish norwegian finnish icelandic greenlandic
  spanish catalan basque portuguese italian greek cypriot maltese turkish polish czech slovak hungarian romanian bulgarian serbian
  croatian slovene slovenian bosnian macedonian montenegrin albanian kosovar moldovan ukrainian russian belarusian estonian latvian lithuanian
  georgian armenian azerbaijani kazakh uzbek turkmen tajik kyrgyz mongolian chinese taiwanese japanese korean vietnamese thai lao cambodian
  burmese malaysian malay singaporean indonesian filipino philippine indian pakistani bangladeshi nepalese nepali bhutanese afghan iranian
  persian iraqi syrian lebanese jordanian israeli palestinian saudi emirati qatari kuwaiti bahraini omani yemeni egyptian libyan tunisian
  algerian moroccan sudanese ethiopian eritrean somali kenyan ugandan tanzanian rwandan nigerian ghanaian ivorian senegalese malian cameroonian
  congolese angolan zambian zimbabwean mozambican namibian botswanan malagasy mauritian canadian mexican guatemalan honduran salvadoran nicaraguan
  panamanian cuban haitian dominican jamaican colombian venezuelan ecuadorian peruvian bolivian brazilian paraguayan uruguayan argentine
  argentinian chilean australian tasmanian fijian samoan maori hawaiian californian texan
  anglo franco sino indo italo afro euro luso hispano germano russo us usa uk eu uae`);
/** They praise it, or say how big it is, how it is given away or for whom. At the start of a kind they are left out. */
export const LOOSE = list(`free open-source open source opensource proprietary commercial public private nonprofit non-profit popular famous large largest small smaller big major minor leading
  main independent simple fast tiny lightweight light-weight powerful beautiful official unofficial successful award-winning
  little mini nice neat cute cool funny fun fancy lovely sleek slick clean elegant gorgeous stunning delightful awesome amazing polished smart clever intelligent handy convenient practical pragmatic
  useful helpful friendly easy quick rapid speedy performant efficient effective robust solid stable reliable secure safe flexible versatile comprehensive complete full whole single pure sane ergonomic idiomatic
  minimal minimalist minimalistic compact concise thin straightforward basic advanced professional enterprise custom special gpl mit bsd licensed lean flat modified flavorful delicious generic universal unified standalone stand-alone experimental progressive informative
  novel magnificent excellent brilliant innovative revolutionary unique blazing blazing-fast bare-bones barebones hackable opinionated configurable customizable customisable extensible modular scalable portable embeddable pluggable`);
/** Before the second word the first one is a part of the thing's name, and stays: "fast food", "open world". */
export const BOUND = new Set(`fast food|open world|open air|open data|open access|open mic|new wave|new age|big data|big band|small business|small arms|small press|large language|large format|large eddy
  |public relations|public transport|public transit|public key|public domain|public address|public health|public policy|public sector|private equity|private key|private label|private security|private investigation
  |free trade|free jazz|free verse|free climbing|early music|early childhood|late night|major league|minor league|independent film|independent music|independent wrestling
  |central processing|central banking|central heating|western film|western music|southern rock|northern soul|middle school|middle grade
  |american football|australian rules|french horn|english language|latin american|african american
  |popular music|popular science|popular culture|commercial vehicle|commercial aviation|commercial property|simple machine|light rail|light novel|light aircraft|full motion|full text|full stack
  |single player|single malt|single cell|single sign-on|personal finance|personal computer|personal care|personal training|professional wrestling|professional services|enterprise resource
  |smart home|smart card|smart contract|smart watch|smart grid|smart city|safe deposit|source code|source control|custom keyboard|clean energy|current affairs|secure shell|mini golf|modern dance|modern art|contemporary art
  |solid state|single board|remote desktop|mobile phone|web browser|web server|web hosting|web design|web development|web archiving|desktop publishing|desktop environment|terminal emulator|remote control|cool jazz|international relations|global positioning|local area|foreign exchange|foreign language|high school
  |free speech|special education|multi-level marketing`.split("|").map((pair) => pair.trim()));
/** Two words that are one of the list above. */
export const LOOSE_PAIR = new Set(`open source|open sourced|open core|high performance|high quality|high level|low level|high speed|cross platform|multi platform|next generation|next gen|command line|real time|general purpose|full featured|light weight
  |feature rich|feature complete|self hosted|zero dependency|type safe|production ready|ad free|super fast|super simple|super lightweight|blazing fast|blazingly fast|lightning fast|dead simple|drop in|all-in-one`.split("|").map((pair) => pair.trim()));
/** Then the project is only an example of the thing, or a copy of another one. */
export const COPY = list("example sample demo tutorial starter boilerplate clone unnamed introductory toy dummy");
/** They say how it works or how it looks, and not what it is. */
export const HOW = list(`visual graphical functional dynamic static automatic asynchronous async synchronous parallel concurrent virtual optional native raw online offline local remote live realtime real-time dark light colorful classic retro vintage
  personal modern modern-retro traditional different alternative cloud serverless industrial prototype alpha beta hobby kawaii internal external hybrid mixed multi cross zero low high deep pre post semi auto self bare quality performance production community super ultra hyper
  ai llm 2d 3d multilingual bilingual collaborative interactive kickstarter`);
/** The place where it runs. "Web browser" and "terminal emulator" say what they are, "web app" does not. */
export const ON_SCREEN = list(`web browser terminal console mobile phone window ui`);
/** They only say where it runs, or how one speaks to it. */
export const RUNS_ON = list(`webapp desktop gui cli tui command-line commandline command line android ios iphone ipad windows linux mac macos osx os x unix pc tablet smartphone cross-platform multi-platform`);
/** They say with what it is made: "C library" says little more than "library". */
export const MADE_WITH = list(`python python3 rust go golang java javascript typescript js ts c c++ c++11 c++14 c++17 c++20 c++23 c# f# cpp csharp ruby php perl swift swiftui kotlin lua haskell scala clojure clojurescript elixir erlang elm dart flutter bash zsh shell posix
  powershell node node.js nodejs deno bun .net dotnet objective-c assembly zig nim ocaml r julia matlab fortran cobol lisp scheme racket html html5 css sass jquery react react.js reactjs native vue vue.js vuejs angular angularjs svelte
  next.js nuxt django flask fastapi rails laravel symfony spring electron tauri qt gtk wpf xamarin webassembly wasm docker webgl webgpu opengl vulkan directx cuda`);
/** So general that they say nothing alone, not even with a word of the lists above. */
export const GENERAL = list(`association society club union body agency department device appliance supplement policy standard expansion accessory attachment peripheral series
  company companies corporation firm business enterprise organisation organization institution group conglomerate holding startup start-up subsidiary division
  service services product products brand trademark software hardware system systems platform program programme application applications app apps website web-site webpage site page portal tool tools toolkit toolbox toolset toolchain kit thing item object
  technology manufacturer maker producer provider supplier developer publisher vendor retailer distributor operator owner
  library framework module package plugin plug-in extension add-on addon add-in addin sdk client utility utilities component components template theme widget suite command class course letter collection guide tutorial file script code codebase
  stack bundle resource resources content data feature range topic topics name title work works piece`);
/** These need a word before them that says for what: "text editor", "card game". */
export const BARE = list(`game engine editor viewer manager machine model server player reader generator`);
/** Before another noun such a word says nothing of it: "software company", "service tool". "File" and "code" do: "file manager". */
export const VAGUE = list(`company companies corporation firm business enterprise organisation organization institution group holding startup start-up subsidiary division manufacturing trading production development service services product products brand trademark software hardware program programme app apps tool tools helper
  utility utilities thing item technology solution project`);
/** Words of the list above that say for what a tool or a library is, when they stand before it. */
export const SAYS_FOR = list("file code content data course letter script page");
/** Before these the name of a program says enough, because they are made for it: "GitHub extension", "Zygisk module". */
export const PART = list("module plugin plug-in extension add-on addon add-in addin client theme");
/** Two words that together say what it is, though neither does alone. */
export const NAMED = new Set(["web framework", "ui framework", "css framework", "gui framework", "ui toolkit", "gui toolkit", "widget toolkit", "application framework", "app framework", "game framework", "ui library", "gui library", "component library", "jquery plugin", "python package", "npm package", "browser extension", "ai agent", "ai assistant", "command shell", "shipping line", "cruise line", "ferry line", "bus line", "tram line", "railway line",
  "screen saver", "voice changer"]);
/** As the last word they name no thing, whatever stands before them. They only point to another one, to a text or to work on it. */
export const EMPTY = list(`solution alternative replacement clone wrapper way place attempt introduction project example examples sample demo demonstration showcase experiment specification spec plan patch implementation reimplementation
  re-implementation rewrite port fork version variant mechanism approach method technique strategy concept idea proposal effort exercise case study proof poc prototype proof-of-concept starter boilerplate skeleton scaffold primer overview
  summary note notes tip tips trick tricks design offering collaboration family dialect segment hack workaround fix answer question list set type kind part aspect form shape level layer side end time line step stage process procedure function operation action task job
  modification mod tweak addition enhancement improvement successor companion counterpart equivalent reference repository repo home source origin joke stuff bit bunch lot number amount area field world era
  helper adapter adaptor binding bindings interface frontend backend front-end back-end environment infrastructure pipeline`);
/** They say how it stands to another thing, and not what it is: "a Quill rival", "a game changer". "Screen saver" stands in NAMED. */
export const RELATION = list(`competitor competitors rival rivals challenger contender killer beater winner changer saver gamechanger timesaver lifesaver replacement alternative substitute clone copy copycat replica imitation lookalike
  knockoff ripoff duplicate twin sibling cousin peer equal equivalent counterpart companion complement successor predecessor precursor forerunner ancestor descendant derivative offshoot spinoff remake reboot sequel prequel continuation homage`);
/** The state of the thing. It is no part of a kind, and what is no longer kept up or is not genuine is not read at all. */
export const STATE = list(`deprecated abandoned archived unmaintained discontinued fake obsolete defunct inactive retired dormant orphaned derelict disused
  unfinished incomplete outdated unsupported unreleased cancelled canceled counterfeit bogus`);
/** These say what it does, or begin what is said about it: "a framework supporting many exchanges", "a company known for shoes". */
export const DOING = list(`supporting targeting providing allowing enabling featuring including containing implementing leveraging combining helping letting giving bringing aiming
  using utilizing utilising having being consisting comprising exposing adding turning mimicking resembling adhering requiring needing following found sold seen worn known called named aka available capable able suitable similar compatible like`);
/**
 * Nouns for something that is made and can be used. In the description of a code project anything may stand, so there the last
 * word must be one of them, or end like "editor". The list only lets a noun pass.
 */
export const THING = list(`app application program software tool utility game videogame library framework toolkit module package plugin plug-in extension add-on addon add-in addin sdk
  engine language database datastore platform system service client website template theme widget component suite
  bot chatbot robot assistant agent kernel runtime shell terminal console dashboard calendar notebook wiki forum cms crm erp ide orm dbms rdbms vm vpn rpg mmorpg daw
  keyboard keypad spreadsheet whiteboard marketplace network proxy firewall gateway registry cache queue firmware middleware malware rootkit bootkit
  protocol font typeface wallet map atlas clock watch camera microscope telescope synth machine model dataset benchmark algorithm distribution distro filesystem
  shop storefront dictionary thesaurus journal diary magazine podcast soundboard jukebox antivirus vault screensaver webserver webmail
  drone car bike lamp piano guitar drum puzzle simulation leaderboard hypervisor`);
/** They end like "editor", but do nothing, or only stand in for another thing. */
export const NO_DOER = list(`wrapper helper adapter adaptor starter primer paper wallpaper reminder container layer number header footer chapter folder poster banner buffer pointer order power user developer engineer member teacher letter other another
  center character manner matter trigger error vector color mirror author factor floor door doctor butler monster master super under over cluster register cover corner border marker holder placeholder identifier modifier multiplier getter setter
  observer decorator iterator operator constructor descriptor selector tensor flavor behavior offer answer river later wonder ladder barrier carrier frontier supplier partner leader worker provider maker publisher producer newer older higher lower
  boiler beginner programmer hacker designer researcher maintainer contributor owner customer consumer sister brother mother father ancestor successor predecessor contender competitor winner killer cheater teaser disclaimer
  whatever whenever however never ever rather either neither together parameter diameter meter chamber timber december september october november summer winter weather leather feather silver copper supper dinner
  sponsor mentor visitor investor actor anchor terror horror humor rumor minor major prior interior exterior senior junior indoor outdoor finger flower tower water fever fiber tiger spider hammer ginger pepper`);
/** They say enough without a word before them. */
export const ALONE = list(`typeface debugger compiler decompiler disassembler linter calculator spreadsheet keylogger rootkit bootkit webserver chatbot firewall hypervisor synthesizer synthesiser wiki screensaver cms crm antivirus`);
/** The small words of English that stand in no noun phrase of this sort. "a" is read apart. */
export const SMALL = list(`i me my mine we us our you your he him his she her it its they them their this these those that such who whom whose which what when where why how
  is are was were be been being am do does did done has have had having can could will would shall should may might must let
  not no nor never none all any each every some both either neither many much more most few less least other another same one two three several
  a an the if then than so but because while although though however also too very just only still already again yet now here there
  please via per plus etc upcoming forthcoming better best faster fastest easier easiest smarter simpler simplest next two three four five six seven eight nine ten several many`);
/** Small words of other languages. One of them shows that the text is not English. */
export const OTHER_TONGUE = list(`der die das den dem des ein eine einen einem einer eines und oder mit im am zum zur ist nicht von vom auf aus bei nach
  le la les un une et ou du de des au aux pour avec dans sur est el los las una unos unas y o en con para por del al es
  il lo gli uno di da della dello dei delle per che e um uma os do da dos das em na no nas nos ao com
  het een van voor met og och av til ett som med pa w i z na dla jest`);
