/**
 * A page that only offers a domain of the name, or says that it is parked. It shows nobody who uses the name, but the address is
 * taken. What decides is the title and the address, not words in the page's text: a site that is used can speak of a sale too.
 * On the first page of the name's own address the words are read widely, because hardly anything else speaks of a sale of "this
 * domain" there. When they may be an offer and may be something else, the page is one that was found and not confirmed. Elsewhere, for
 * example in news, every part of the title must be understood, but for a page of a market.
 */
import type { Offer } from "./facts.ts";
import { partsOf } from "./kind.ts";
import { domainLabel, fold, hasLabel, sameName } from "./names.ts";

/** Where names are offered for sale, or stand until somebody uses them. */
const SELLERS = ["sedo.com", "sedoparking.com", "dan.com", "afternic.com", "hugedomains.com", "godaddy.com", "undeveloped.com", "brandbucket.com", "squadhelp.com", "atom.com", "buydomains.com",
  "domainmarket.com", "efty.com", "above.com", "bodis.com", "parkingcrew.net", "namecheap.com", "porkbun.com", "dynadot.com", "uniregistry.com", "domainnamesales.com", "spaceship.com",
  "namebrokers.com", "domainnames.com", "domainagents.com", "snapnames.com", "namejet.com", "dropcatch.com", "saw.com", "mediaoptions.com", "gritbrokerage.com", "brandpa.com", "brandroot.com", "novanym.com", "flippa.com",
  "epik.com", "name.com", "namesilo.com", "sav.com", "parklogic.com", "networksolutions.com"];
export const isSeller = (host: string): boolean => SELLERS.some((seller) => host === seller || host.endsWith(`.${seller}`));
/** A host that says itself that it is about domains. Alone it proves nothing: so may a firm's. */
export const speaksOfDomains = (host: string): boolean => /(?:^domains?|domains|domain-?names?)$/.test(domainLabel(host));
/** Of these the business is to sell names, so nobody else is meant when one is named. The others also keep names and websites for those who use them. */
const MARKETS = ["sedo", "dan", "afternic", "hugedomains", "undeveloped", "brandbucket", "squadhelp", "atom", "buydomains", "domainmarket", "efty", "uniregistry", "domainnamesales", "namebrokers", "domainnames", "domainagents", "snapnames", "namejet",
  "dropcatch", "saw", "mediaoptions", "gritbrokerage", "brandpa", "brandroot", "novanym", "flippa"];
/** Words that may mean something else than the seller of that name. They count with their ending only: "Dan.com", not "Dan". */
const WORDS = ["dan", "atom", "saw", "undeveloped", "above", "name", "sav", "epik", "spaceship"];
/** A part of a title that names a seller by its own name: "Sedo", "at Dan.com", "Sedo GmbH". */
function sellerIn(part: string): "market" | "other" | null {
  const called = part.replace(/^(?:at|on|by|via|with|from|powered by) /, "").replace(/ (?:gmbh|inc|llc|ltd)$/, "").replace(/^www\./, "");
  const seller = SELLERS.find((one) => called === one || (called === domainLabel(one) && !WORDS.includes(called)) || (/^(?:huge domains|brand bucket|go daddy)$/.test(called) && fold(called) === domainLabel(one)));
  return seller ? (MARKETS.includes(domainLabel(seller)) ? "market" : "other") : null;
}
/** Words of the trade in domains, as a whole part of a title beside the name. Alone they do not say whether somebody uses the name for it. */
const KIND_OF = "(?:(?:the|a|an|our|your|expert|professional|leading|best|top|trusted|independent|exclusive|website|web|internet|global|premium|ultra-?premium|brandable|expired|aged|short|rare|\\.?[a-z]+\\.[a-z]+|\\.[a-z]+) )*";
const DOMAINS = "(?:domains?|domain ?names?)";
const ABOUT_IT = "(?:[,:]? (?:services?|for|in|at|by|from|to|and|&|with|on|of|since|online|company|agency|marketplace|team) ?.*)?";
const TRADE = new RegExp(`^(?:${[
  `${KIND_OF}(?:${DOMAINS}|name)[ -]?(?:brokers?|brokerage|broking|marketplaces?|aftermarket)${ABOUT_IT}`, `${KIND_OF}${DOMAINS} (?:markets?|exchange|auctions?|investors?|investing|investments?|portfolio|traders?|trading|resellers?|sellers?|sales?|flipping)${ABOUT_IT}`,
  `${KIND_OF}(?:(?:ultra-?)?premium|brandable|expired|aged|exclusive|rare) (?:website |web |\\.[a-z]+ )?${DOMAINS}${ABOUT_IT}`, `${KIND_OF}(?:domains|domain ?names) (?:for sale|available|to buy)${ABOUT_IT}`,
  `(?:buy|sell|buying|selling|trade|trading)(?:(?:,| and| or| &|,? and) (?:buy|sell|buying|selling|trade|trading))* ${KIND_OF}${DOMAINS}${ABOUT_IT}`, `${DOMAINS}|\\S*(?<!sub)(?:domains|domain-?names?|name-?brokers?)(?:\\.[a-z]{2,})?`,
  `${DOMAINS} parking(?: .*)?`, "parking page(?: .*)?", "parked(?: (?:domains?|page|site|website|web page|names?|free|on|at|by|with) ?(?:\\S+\\.\\S+)?)?",
  "domain-?(?:handel|händler|börse|makler|broker|vermittlung|verkauf|parking)(?: .*)?", "premium-?domains?(?: .*)?", "geparkt", "courtiers? (?:en|de) (?:noms? de )?domaines?(?: .*)?", "(?:(?:vente|achat) (?:et (?:vente|achat) )?de )?noms? de domaines?(?: (?:premium|à vendre|en vente).*)?", "(?:page|site|domaine) (?:parquée?|garée?)",
  "(?:corredor(?:es)?|agentes?|brokers?) de (?:nombres de )?dominios?(?: .*)?", "dominios? premium(?: .*)?", "(?:(?:compra(?:venta)?|venta)(?: y venta)? de )?dominios(?: en venta)?", "(?:dominio|página|sitio) (?:aparcad[oa]|estacionad[oa])",
].join("|")})$`);
/** The domain itself, as the thing that is spoken of: one domain, and no "domain broker", "domain-driven" or "public domain". */
const THING = new RegExp(`(?<=^|[\\s("'])(?<!(?:public|eminent|protein|binding|time|frequency) )(?:(?<name>nom de domaine|domain ?name)|domain|(?<estate>domaine)|dominio)(?<next>$|(?=[\\s.!?)…]))`);
const DEAL = "sales?|sell|selling|buy|buying|purchase|purchasing|acquire|lease|leased|leasing|rent|rented|renting|rental|auction|auctioned|bid|available|offers?|offered";
const DEALS = new RegExp(`(?<![\\p{L}\\d-])(?:${DEAL}|(?:ver)?kaufen|verkauf|verkauft|(?:ver)?mieten|vermietung|pachten|auktion|versteigert|versteigerung|verfügbar|angebot|vendre|vente|acheter|louer|location|enchères?|disponible|offre|venta|vender|comprar|alquilar|alquiler|subasta|oferta)(?![\\p{L}\\d-])`, "u");
/** What stands behind "domain" when it is not a word for something else, such as a domain registration. "§" is the name or its address. */
const GOES_ON = /^(?:§|is|are|may|might|can|could|has|was|will|for|to|on|at|by|from|in|with|now|here|today|up|via|through|available|address|sale|lease|rent|auction|offers?|ends?|price|steht|ist|wird|kann|zu|zum|jetzt|mieten|kaufen|pachten|verfügbar|est|à|en|peut|disponible|está|esta|a|se|puede|[-–—|/&]?\d.*|[$€£].*)$/;
/** One domain of many, so somebody sells domains there. */
const ANY_OF = /(?:^|\s)(?:a|an|any|your|another|some|every|each|eine|ihre|deine|un|une|votre|su|tu)(?: \S+)? $/;
const DENIED = /(?<!\p{L})(?:not|never|no longer|isn['’]t|nicht|keine?|pas|plus|no (?:está|esta|es))(?!\p{L})/u;
const TEACHES = /(?:^|\s)(?:how|why|what|when|guide|tips|explained|learn)(?:\s|$)/;
/** What may follow a whole sentence of an offer: what the visitor is asked to do. */
const INVITES = /^(?:please |click |to )?(?:inquire|enquire|contact|buy|bid|order|make|get|click|call|see|learn|view|lease|rent|own|price|offers?|now|today|here|\d|[$€£])/;
/** That a thing can be had, with nothing said of what: "for sale or lease", "zu verkaufen". Whose words these are, only the rest of the title tells. */
const TO_HAVE = "(?:(?:now|currently|also) )?(?:for|to|up for|available for|available to) (?:sale|rent|lease|let|purchase|auction)(?:(?: or | and | & |/)(?:for )?(?:sale|rent|lease|let))*(?: now)?|(?:jetzt )?(?:zu (?:verkaufen|vermieten|mieten|verpachten)|zum verkauf)|à (?:vendre|louer)|en vente|en (?:venta|alquiler)|a la venta";
const PRICE = "(?: (?:for|at|only|from|just|-|–))*(?: ?(?:usd|eur|[$€£]) ?)?\\d[\\d.,]*k?(?: ?(?:usd|eur|dollars|euros|[$€£]))?(?: ?(?:/|per |a )(?:month|year|mo|yr))?";
const HAD = `(?:${TO_HAVE})(?:${PRICE})?`;
const ONLY_HAD = new RegExp(`^(?:${HAD})$`);
/** The thing is the name or its address, and nothing else is said. */
const HAD_ITSELF = new RegExp(`^(?:§ (?:(?:is|may be|might be|ist|steht|est|está|esta) )?(?:${HAD})(?: ?\\?)?|(?:(?:${TO_HAVE})|selling|se (?:vende|alquila)) (?:the )?§(?:${PRICE})?)$`);
/** The owner of a house writes this as well. */
const BY_OWNER = /(?:^| )by (?:the )?owner$/;
const ASIDE = new RegExp(`^(?:${PRICE}|(?:please )?(?:contact|inquire|enquire|call|email|click|buy|bid|order)(?: (?:us|now|here|today|for (?:the )?price|the owner))*)$`);
/** Said of the name or of its address, this tells nothing of who uses it: the name may be a thing that can be had. */
const STATUS = /^(?:(?:is|has|may be|might be) (?:(?:now|still|currently|also|again|been) )?)?(?:available|expired)$|^(?:(?:ist |wieder )*(?:verfügbar|abgelaufen)|(?:est )?(?:disponible|expiré)|(?:está |ha )?(?:disponible|expirado|caducado))$/;
/** The usual title of a page that a seller of domains shows until somebody uses the address. */
const FILLED = /^(?:§ )?(?:(?:resources (?:and|&) information|information (?:and|&) resources)(?: (?:on|about|for) §)?|informationen zum thema(?: §)?|ressources et informations?(?: (?:concernant|sur) §)?|(?:recursos e información|información y recursos)(?: (?:de|sobre) §)?|the leading § site on the net)$/;
const set = (...lists: string[]) => new Set(lists.join(" ").split(" "));
/** Words of a deal and of the domain as its thing. Taken away from a title with the whole address, they leave what says who is there. The nouns of a business ("rentals", "auctions") are not among them. */
const TRADE_WORDS = set(
  "sale sales sell selling seller sold buy buying buyer purchase purchasing acquire acquired acquiring acquisition lease leased rent rented let auction auctioned offer offers offered bid bids price priced negotiable inquire enquire inquiry enquiry inquiries enquiries available availability owner now today premium domain",
  "verkaufen verkauf verkaufe verkauft kaufen kauf erwerben erwerb mieten miete vermieten vermietung pachten verpachten versteigerung auktion angebot angebote gebot gebote bieten preis anfrage anfragen verfügbar inhaber eigentümer besitzer jetzt heute domäne",
  "vendre vente vends vend vendu acheter achetez achat acquérir louer enchère enchères offre offres prix disponible propriétaire maintenant aujourd hui domaine",
  "venta vende vender vendo vendido comprar compra compre alquilar alquiler subasta oferta ofertas precio dueño propietario ahora hoy dominio",
  "vendita vendesi vendere venduto acquista acquistare acquisto comprare affitto affittasi affittare asta offerta offerte prezzo disponibile proprietario ora adesso subito oggi",
  "venda vendido adquirir aquisição alugar aluguel aluguer arrendar leilão preço disponível dono proprietário agora hoje domínio",
  "koop kopen verkoop verkopen verkocht huur huren verhuren verhuur overname overnemen veiling bod bieden prijs beschikbaar eigenaar nu vandaag domein domeinnaam");
/** Politeness and small words. No word that denies is here, for "not for sale" is said by who is there. */
const FILLER = set(
  "a an the this that it its is are be been was were has have had may might can could will would do does you your yours our we us i me my to of for at on in by from with via through up out and or & if here there still currently also only just very please kindly thanks thank welcome hello click learn more info information details contact call email reach get own grab secure claim reserve make place submit send take taking accept accepting accepted consider considering considered open invited want like interest interested looking great best good perfect exclusive rare direct directly immediate immediately request site website webpage web page homepage name address url s re ll ve d l m",
  "zu zum zur die der das den dem diese dieser dieses ist steht wird werden kann sind sie ihr ihre mit für bei von und oder hier nur noch bitte danke willkommen wir uns auf an am im ein eine einen abgeben machen kontakt kontaktieren mehr infos webseite seite adresse",
  "à en le la les ce cette ces de du des est sont peut être pour par sur chez et ou ici nom faire faites une un votre vos nous contactez contacter merci bienvenue aux",
  "el esta está este se del por para con y o una su tu aquí ya nombre sitio página hacer haga haz gracias bienvenido puede ser",
  "il lo questo questa è e di da per fai fare nome sito pagina qui contatta grazie benvenuto può essere all si un",
  "os as do da dos uma seu aqui já pode faça fazer contato contacto obrigado em ao",
  "te het deze dit staat wordt kan van voor op bij met hier naam een uw doe graag bedankt welkom ter aanvraag");
/** Clear words of an offer when nothing else is left. "§" is the address. */
const OFFERED = new RegExp(String.raw`(?<![\p{L}\d])(?:${[
  "(?:for|to) (?:immediate )?(?:sale|purchase|acquisition|lease|rent|let|auction|buy|acquire)", "(?:at|by) auction", "buy|purchase|acquire", "(?:lease|rent|bid) (?:it|this|now|today|here|§)", "lease to own", "or best offer",
  "(?:make|place|submit|send)(?: us| me)?(?: an?| your| the)?(?: best)? (?:offer|bid)", "(?:taking|accepting|considering|open to|all) offers|offers (?:accepted|considered|invited|welcome)", "§ (?:(?:is|may be|might be) )?(?:(?:now|still|currently|also) )?available",
  "zu (?:verkaufen|vermieten|verpachten|mieten)|zum (?:verkauf|kauf)|verkaufe|kaufen|erwerben|mieten|pachten|(?:angebot|gebot) (?:abgeben|machen)", "à (?:vendre|louer)|en vente|vends|acheter|achetez|acquérir|louer|(?:faire|faites) (?:une |votre )?offre|aux enchères",
  "(?:en|a la) venta|se (?:vende|alquila)|vendo|comprar|compre|compra|alquilar|en (?:alquiler|subasta)|(?:hacer|haga|haz) (?:una |su |tu )?oferta", "in (?:vendita|affitto)|vendesi|si vende|acquista(?:re)?|comprare|affittasi|all asta|(?:fai|fare) (?:una |un )?offerta",
  "[àa] venda|vende se|adquirir|alugar|para arrendar|em leilão|(?:faça|fazer) (?:uma |sua )?oferta", "te (?:koop|huur)|kopen|koop (?:nu|deze|§)|huren|ter overname|(?:doe|plaats) (?:een |uw )?bod",
].join("|")})(?![\p{L}\d])`, "u");
/** "Buy now at name.com", "buy and sell": the address is the place where something is sold, and it is not said what. */
const SOLD_THERE = /(?<!(?:offer|bid|gebot|offre|oferta|offerta|bod) )(?<![\p{L}\d])(?:at|on|from|by|with|via|bei|auf|chez|sur|su|em|bij|op) §|(?<!\p{L})(?:buy|kaufen|acheter|comprar?|comprare|kopen)(?: (?:&|and|or|und|oder|et|ou|y|o|e|en|of))? (?:sell|verkaufen|vendre|vender|venta|venda|vendere|verkopen)(?!\p{L})|(?<!\p{L})sell(?: (?:and|or))? buy(?!\p{L})/u;
/** Two words of a deal beside the name are a trade as often as an offer: "Buy & Sell", "An- und Verkauf". They say of nothing that it can be had. */
const GETS = "buy|purchase|rent|lease|kaufen|mieten|acheter|louer|comprar|alquilar|comprare|affittare|alugar|kopen|huren";
const HAS = "(?:for|to) (?:sale|rent|lease|let)|zu (?:verkaufen|vermieten)|à (?:vendre|louer)|en (?:venta|vente|alquiler)|à venda|in (?:vendita|affitto)|te (?:koop|huur)";
const TRADED = "sell|sale|an-?|ankauf|kauf|verkauf|verkaufen|vermieten|achat|vente|vendre|location|compra|venta|vender|alquiler|venda|aluguel|acquisto|vendita|vendere|affitto|koop|verkoop|verkopen|huur|verhuur|verhuren";
const AND = "(?: ?[&+/] ?| (?:and|or|und|oder|et|ou|y|o|e|en|of) )";
const PAIR = new RegExp(`^(?:(?:${GETS}|${HAS}|${TRADED})${AND}(?:${GETS}|${HAS}|${TRADED})|compra[ -]?venta)$`);
/** "Buy or lease name.com" and "For sale or lease: name.com" say what can be had. */
const ITS_PAIR = new RegExp(`^(?:(?:${GETS})${AND}(?:${GETS})|(?:${HAS})${AND}(?:${HAS}|sale|rent|lease|let)):? §$`);
/** The same offers in languages of which we know only these words, without the address and any signs: of this one domain, of a domain or of many, and of anything. */
const ONE_SOLD = /^(?:[此本该]域名 ?(?:正在|现|可|待)?(?:出售|转让|售)中?|この ?ドメイン名? ?[をはの]? ?(?:販売中?|売ります)|(?:этот )?домен прода[её]тся|прода[её]тся (?:этот )?домен|(?:ta )?domena (?:jest )?na sprzedaż|satılık (?:alan adı|domain)|(?:bu )?alan adı satılık|(?:denna |dette )?(?:domän(?:en|namn)?|domæne(?:t|navn)?) (?:är |er )?(?:till salu|til salg))$/;
const DOMAIN_SOLD = /^(?:域名 ?(?:出售|转让)|出售域名|ドメイン名? ?販売|купить домен)$/;
const ANY_SOLD = /^(?:出售|売ります|прода[её]тся|na sprzedaż|satılık|till salu|til salg)$/;
/** "This domain", when nothing denies. */
const THIS_ONE = /^此域名(?!.*[不非])/;
/** A shop has a sale. */
const OWN_SALE = /^(?:the |our )?sales?(?: is)?(?: now)?(?: on)?(?: now)?(?: \d{4})?$/;
const LETS = /(?<!\p{L})(?:leas(?:e|ed|ing)|rent(?:al|ed|ing)?|to let|(?:ver)?mieten|vermietung|(?:ver)?pachten|louer|location|alquil(?:ar|er|a)|affitt(?:o|asi|are)|alug(?:ar|uel|uer)|arrendar|huur|huren|verhuren|verhuur)(?!\p{L})/u;
const SELLS = /(?<!\p{L})(?:sales?|sell|selling|buy|buying|purchas(?:e|ing)|acqui(?:re|sition)|auction(?:ed)?|verkauf\p{L}*|kauf(?:en)?|erwerben|auktion|versteiger\p{L}*|vendre|vente|vends|achet\p{L}*|achat|enchères?|vent?a|vend[eo]|vender|compra\p{L}*|compre|subasta|vendita|vendesi|acquist\p{L}*|asta|leilão|adquirir|koop|kopen|verkoop|verkopen|overname|veiling)(?!\p{L})/u;
/** A part of a title that is the name of a market. It counts only beside words of an offer. */
const isMarketName = (part: string): boolean => isSeller(part.replace(/^www\./, "")) || SELLERS.some((seller) => fold(part) === fold(domainLabel(seller))) || /^(?:\S+ )?\S*(?:domains?|domain ?names?|aftermarket|name ?brokers?)(?:\.[a-z]{2,})?$/.test(part);

const SALE = "(?:for sale|available for (?:sale|purchase))";
const IS = "(?:is|may be|might be) (?:(?:now|currently|also) )?";
const ACT = "(?:inquire|enquire|buy|order|bid) (?:now|today|here)|make (?:an|your) offer|get a (?:price|quote)";
/** What may follow: a price, and what the visitor is asked to do. */
const TAIL = String.raw`(?: for \$?\d[\d.,]*)?(?:[.!] (?:${ACT}))?`;
const DOMAIN = "(?:(?:ultra-?)?premium )?(?:website |web )?domain(?: name)?";
/** The signs that quote something. */
const QUOTES = "[\"'“”„‟‘’‚‛«»‹›]";
/** A question mark and the dots of a cut title stay: what they leave open is not certain. */
const tidy = (part: string) => part.toLowerCase().replace(/\s+/g, " ").replace(/(?<![.!])(?:!+|\.)$/, "").replace(/^[¿¡]/, "");
/** However the hyphens are set. */
const spelled = (labels: string[]) => labels.map((label) => [...label].join("-?")).join("|");
const hostWithout = (url: URL) => url.hostname.toLowerCase().replace(/^ww(?:w|\d+)\./, "");

const FIRST_PAGE = /^\/(?:(?:lander|parking|(?:domain-?)?for-?sale|(?:index|default|home)(?:\.\w+)?)\/?)?$/i;
/** "unclear": it may be an offer, or it only speaks of the trade in domains. Who uses the name is not known then. */
type AtHome = Offer | "unclear" | null;
/** The wide reading, for the first page of the name's own address. */
function atHome(title: string, host: string, name: string, labels: string[]): AtHome {
  const address = String.raw`(?:https?:\/\/)?(?:www\.)?(?<at>(?:${spelled(labels)})(?:\.[a-z]{2,}){1,2})\/?`;
  const site = "(?:web ?site|site|web ?page)";
  const named = `(?:(?:(?:the|die|diese|le|ce|el|este) )?(?:${DOMAIN}|nom de domaine|domaine|dominio) )?${address}(?: ${DOMAIN})?`;
  const thisDomain = `(?:this|the) ${DOMAIN}|diese domain|(?:le|ce) (?:nom de )?domaine|(?:el|este) dominio`;
  const thisPlace = `${thisDomain}|this (?:${site}|name)|diese (?:web ?site|webseite|internetseite|seite)|ce site(?: web)?|este sitio(?: web)?`;
  const sale = `(?:(?:${IS}(?:listed )?|(?:has been )?listed )?${SALE}|(?:steht |ist )?(?:zu verkaufen|zum verkauf)|(?:est )?(?:à vendre|en vente)|(?:está |esta )?(?:en venta|a la venta))`;
  const free = `(?:${IS})?available`;
  const tail = String.raw`(?: for (?:[$€£] ?)?\d[\d.,]*(?: ?(?:usd|eur|dollars|euros))?)?(?: (?:at|on|via|through|from) [^.!?]+)?(?:[.!] (?:${ACT})| ?(?:\.{3}|…))?`;
  const words = (...all: string[]) => (part: string) => {
    for (const one of all) {
      const match = new RegExp(`^(?:${one})$`).exec(part);
      if (match) return { at: match.groups?.at };
    }
    return null;
  };
  const isName = (part: string) => sameName(part, name);
  const bare = words(address);
  // Quoted alone, the name is still the name. A whole sentence in quotation marks is somebody's words.
  const plain = title.replace(/&nbsp;|&#160;/gi, " ").replace(new RegExp(`(?<![\\p{L}\\d])${QUOTES}([^"“”„«»‹›]+?)${QUOTES}(?![\\p{L}\\d])`, "gu"), (quoted, inner: string) => (isName(inner) || bare(inner.toLowerCase()) ? inner : quoted));
  // A name that is such a word itself stays the name.
  const all = partsOf(plain).map(tidy);
  const parts = all.filter((part) => !isName(part));
  const isMarket = (part: string) => !isName(part) && isMarketName(part);
  /** "Zuvaqen Domain Brokers" and "zuvaqen.com at Sedo": what stands beside the name in the same part. */
  const beside = (part: string): string => {
    const tokens = part.split(" ");
    for (let n = tokens.length - 1; n > 0; n--) {
      const [head, tail] = [tokens.slice(0, n).join(" "), tokens.slice(-n).join(" ")];
      if (isName(head) || bare(head)) return tokens.slice(n).join(" ");
      if (isName(tail) || bare(tail)) return tokens.slice(0, -n).join(" ").replace(/ (?:by|from|at)$/, "");
    }
    return part;
  };

  /** The part with "§" for the name and for its address. */
  const masked = (part: string): string => {
    const tokens = part.replace(new RegExp(address, "g"), "§").split(" ");
    for (let i = 0; i < tokens.length; i++) for (let n = Math.min(6, tokens.length - i); n > 0; n--) if (isName(tokens.slice(i, i + n).join(" "))) tokens.splice(i, n, "§");
    return tokens.join(" ");
  };
  /** What a part says of the domain itself and of a deal, in any order. "lone": not of which domain. */
  const dealIn = (part: string): "offer" | "lone" | "doubt" | null => {
    const text = masked(part);
    const thing = THING.exec(text);
    if (!thing || /^["“'„«]/.test(part) || DENIED.test(text)) return null;
    const [before, behind] = [text.slice(0, thing.index), text.slice(thing.index + thing[0].length).trimStart()];
    if (!DEALS.test(`${before} ${behind}`)) return /(?:^|\s)(?:expired|abgelaufen|expiré|expirado|caducado)$/.test(behind) && text.includes("§") ? "doubt" : null;
    const [next = "", then = ""] = behind.split(" ").map((word) => word.replace(/[.!?…)]+$/, ""));
    if (!/^[.!?…)]/.test(behind) && next !== "" && !GOES_ON.test(next)) return null;
    // "Domain auction platform", "buy your domain here", "buy a domain at Name": somebody sells domains.
    const isTrade = next === "offers" || (/^(?:sale|lease|rent|auction|offer)$/.test(next) && then !== "" && !GOES_ON.test(then));
    if (ANY_OF.test(before)) return TEACHES.test(text) ? null : "doubt";
    if (isTrade || TEACHES.test(text) || /(?:^|\s)(?:at|from|with|by|on|via) §$/.test(text) || /[.!?…]\s+(.+)$/.exec(text)?.[1]?.match(INVITES) === null) return "doubt";
    // "Domaine" is an estate in French too.
    if (thing.groups?.estate && !/(?:^|\s)ce $/.test(before)) return "doubt";
    return text.includes("§") || /(?:^|\s)(?:this|the|that|our|diese|die|ce|le|este|el)(?: \S+)? $/.test(before) ? "offer" : "lone";
  };
  /** Whether the thing to be had is the address, the name, or not said in this part. */
  const hadIn = (part: string): "address" | "name" | "unsaid" | "by owner" | null => {
    if (/^["“'„«]/.test(part)) return null;
    const isByOwner = BY_OWNER.test(part);
    const text = masked(part.replace(BY_OWNER, ""));
    if (ONLY_HAD.test(text)) return isByOwner ? "by owner" : "unsaid";
    if (!HAD_ITSELF.test(text)) return null;
    const isOfAddress = new RegExp(address).test(part);
    return isByOwner && !(isOfAddress && /sale/.test(part)) ? "by owner" : isOfAddress ? "address" : "name";
  };
  /** "Get name.com" may be said of a shop as well. */
  const isGot = (part: string) => /^(?:get|own|grab|secure|claim|reserve|register) (?:the )?(?:domain )?§(?: (?:now|today|here))?$/.test(masked(part)) && new RegExp(address).test(part);

  const it = `(?:${named}|${thisPlace})`;
  /** A title that asks is there to sell it. */
  const asked = [`(?:is|are) ${it} (?:(?:still|now|currently|really|also) )?(?:${SALE}|available|to buy)`, `(?:(?:do you |would you )?(?:want|like|wish) to|(?:are you )?(?:interested|looking)(?: in| to)?|how to) (?:(?:buy|own|purchase|acquire|get)(?:ing)? )?${it}`,
    `(?:ist|steht) ${it} (?:noch )?(?:zu verkaufen|zum verkauf|zu haben)`, `(?:est-ce que )?${it} (?:est|est-il|est-elle) (?:à vendre|en vente|disponible)`, `(?:está|esta) ${it} (?:en venta|a la venta|disponible)`];
  /** Enough alone, whatever else stands in the title. */
  const rented = `(?:${IS})?(?:available )?(?:for (?:lease|rent)|up for auction|to (?:let|rent))`;
  const offers = words(`(?:${named}|${thisPlace}) ${rented}${tail}(?: ?\\?)?`, `(?:${named}|${thisDomain}) (?:can|could|may|might) be yours${tail}`, `(?:lease|rent|bid on) (?:${named}|${thisPlace})`, `${named} ${sale}${tail}(?: ?\\?)?`, `(?:${thisPlace}) ${sale}${tail}(?: ?\\?)?`, ...asked.map((one) => `${one}(?: ?\\?)?(?: (?:${ACT}))?`), `${named} ${free}`, `(?:${thisDomain}) ${free}`,
    `(?:buy|purchase|acquire|make an offer (?:on|for)|(?:inquire|enquire) about) ${named}`, `(?:buy|purchase|acquire|get|own|make an offer (?:on|for)|(?:inquire|enquire) about) this (?:${DOMAIN}|${site}|name)`,
    `(?:diese domain|(?:die )?domain ${address}) kaufen`, `acheter (?:ce (?:nom de )?domaine|(?:le (?:nom de )?domaine )?${address})`, `comprar (?:este dominio|(?:el dominio )?${address})`);
  const parked = words(`(?:${named}|${thisPlace}|${site}|${DOMAIN}) (?:is )?parked(?: free)?(?: (?:at|by|with|on) \\S+)?`, `(?:${named}|${thisDomain}) (?:ist geparkt|est (?:parqué|garé)|está (?:aparcado|estacionado))`,
    `(?:${named}|this ${DOMAIN}) (?:is |has been )?registered(?: (?:at|with|by) \\S+)?`, "registered (?:at|with|by) \\S+\\.\\S+", "(?:parked free,? )?courtesy of (?:an? )?\\S+");
  /** Words of an offer that do not say of what. They count when nothing else stands in the title but the name and a market. */
  const speaks = words(`(?:a |an )?${DOMAIN} (?:${sale}${tail}|${free})`, `(?:a )?(?:web ?site|domaine|nom de domaine|dominio) ${sale}`);
  const mayParked = words(`parked ${DOMAIN}`, `${DOMAIN} parked`, "parking page", `(?:web|${DOMAIN}) parking(?: page)?`, "parked free", "parked (?:free )?(?:at|by|with) \\S+", "geparkte domain", "domaine (?:parqué|garé)", "dominio (?:aparcado|estacionado)");
  /** A firm or a shop of the name says this too, so with anything else beside it, it says nothing. */
  const trades = words("(?:(?:premium )?domain(?: name)?|name) broker(?: services?)?", "(?:ultra-?)?premium domain(?: name)?", "make an offer");
  const ofName = (part: string) => {
    const said = /^(?:buy|purchase|acquire) (.+)$/.exec(part)?.[1];
    if (said) return isName(said) ? "buy" : null;
    const sold = new RegExp(`^(.+?) ${sale}${tail}$`).exec(part)?.[1];
    return sold && isName(sold) ? "sale" : null;
  };
  const isParkedName = (part: string) => isName(/^(.+?) (?:is parked(?: free)?(?: (?:at|by|with|on) \S+)?|(?:is )?registered (?:at|with|by) \S+\.\S+)$/.exec(part)?.[1] ?? "");

  const whole = parts.map(masked).join(" ");
  const isToLet = LETS.test(whole) && !SELLS.test(whole);
  const said = (at: string | undefined): Offer => ({ own: host, ...(at && at !== host && { named: at }), ...(isToLet && { toLet: true as const }) });
  /** A title with the whole address in it, when only words of a deal stand beside it. Then it does not say what the site is or does. */
  const onlyDeal = (): AtHome => {
    const at = parts.flatMap((part) => new RegExp(String.raw`(?<![\p{L}\d@.-])${address}(?![\p{L}\d-])`, "u").exec(part)?.groups?.at ?? [])[0];
    if (!at || parts.some((part) => /^["“'„«]/.test(part) && !bare(part.replace(/["“”'„«»]/g, "").trim()))) return null;
    const rest = parts.filter((part) => bare(part) || !sellerIn(part)).map(masked).map((part) => part.replace(/ (?:at|on|by|via|with|from|powered by) \S+(?: \S+)?$/, (end) => (sellerIn(end.trim()) ? "" : end))
      // "BIN $1,999", "$2,500 OBO" and "$49/month"
      .replace(/(?<![\p{L}\d])bin(?= (?:usd |eur )?[$€£] ?\d)/gu, "buy now").replace(/(?<=\d) obo(?!\p{L})/gu, " or best offer")
      .replace(new RegExp(`(?<![\\p{L}\\d])(?:usd|eur|gbp) ?(?=\\d)|(?<=\\d)k?(?: ?(?:usd|eur|gbp|dollars?|euros?))?(?: ?(?:/|per |a )(?:month|year|mo|yr))?(?![\\p{L}\\d])`, "gu"), " "));
    const words = rest.join(" ").split(/[^\p{L}\p{N}§&]+/u).filter(Boolean);
    const beside = words.filter((word) => word !== "§" && !/^\d+$/.test(word));
    if (!beside.some((word) => TRADE_WORDS.has(word)) || !beside.every((word) => TRADE_WORDS.has(word) || FILLER.has(word))) return null;
    if (OWN_SALE.test(words.filter((word) => word !== "§").join(" "))) return null;
    const text = words.join(" ");
    return OFFERED.test(text) && !SOLD_THERE.test(text) ? said(at) : "unclear";
  };
  /** The same in the languages of ONE_SOLD. "For sale" alone counts only with the address, and with nothing else that says what the site is. */
  const soldAbroad = (): AtHome => {
    const rest = parts.filter((part) => !isMarket(part) && !sellerIn(part)).map((part) => masked(part).replace(/[\p{P}\p{S}\s]+/gu, " ").trim()).filter(Boolean);
    const at = parts.flatMap((part) => new RegExp(address).exec(part)?.groups?.at ?? [])[0];
    const isAll = (...ways: RegExp[]) => rest.length > 0 && rest.every((part) => ways.some((way) => way.test(part)));
    if (isAll(ONE_SOLD) || (at && isAll(ONE_SOLD, DOMAIN_SOLD, ANY_SOLD))) return said(at);
    return isAll(ONE_SOLD, DOMAIN_SOLD) || rest.some((part) => ONE_SOLD.test(part) || THIS_ONE.test(part)) ? "unclear" : null;
  };
  for (const part of parts) {
    const offer = offers(part);
    if (offer) return said(offer.at);
  }
  // Who sells names under a name of its own is known by it.
  const isKnownSeller = isSeller(host);
  /** Nothing but such a pair stands beside the name. */
  const isPair = (part: string) => PAIR.test(beside(part)) && !HAD_ITSELF.test(masked(part));
  if (!isKnownSeller && parts.some(isPair) && parts.every((part) => bare(part) || isPair(part)) && !ITS_PAIR.test(masked(tidy(plain)))) return "unclear";
  const foreign = isKnownSeller ? null : soldAbroad();
  if (foreign) return foreign;
  const deals = new Map(isKnownSeller ? [] : parts.map((part) => [part, dealIn(part)]));
  const had = new Map(isKnownSeller ? [] : parts.map((part) => [part, hadIn(part)]));
  const hasHad = (...ways: string[]) => parts.some((part) => ways.includes(had.get(part) ?? ""));
  const itself = parts.find((part) => had.get(part) === "address");
  if (itself) return said(new RegExp(address).exec(itself)?.groups?.at);
  // "For sale: the domain Name"
  const isSaidApart = parts.some((part) => had.get(part) === "unsaid" || part === "available");
  const dealt = parts.find((part) => deals.get(part) === "offer" || (isSaidApart && !isKnownSeller && dealIn(`${part} for sale`) === "offer"));
  if (dealt) return said(new RegExp(address).exec(dealt)?.groups?.at);
  const hasMarket = parts.some(isMarket);
  const isOther = (part: string) => !bare(part) && !isMarket(part) && ![speaks, mayParked, trades].some((of) => of(part)) && !ofName(part) && !deals.get(part) && !had.get(part) && !ASIDE.test(part) && !STATUS.test(beside(part));
  const isAll = !parts.some(isOther);
  if (isAll && parts.some((part) => deals.get(part) === "lone" || speaks(part) || trades(part) || (hasMarket && ofName(part)))) return said(parts.flatMap((part) => bare(part)?.at ?? [])[0]);
  // "For sale: Name" and "name.com | For sale", with nothing else that could be the thing.
  if (isAll && !hasHad("by owner") && (hasHad("name") || (hasHad("unsaid") && parts.length + Number(all.length > parts.length) > 1))) return said(parts.flatMap((part) => bare(part)?.at ?? [])[0]);
  // "name.com - parked" at name.io does not say that this page is parked, nor who is there.
  const isOfOther = parts.some((part) => { const at = bare(part)?.at ?? parked(part)?.at; return at && at !== host; });
  const parkedHere: AtHome = isOfOther ? "unclear" : { own: host, parked: true };
  const isFilled = !isKnownSeller && parts.some((part) => FILLED.test(masked(part)));
  if (isFilled && (hasMarket || parts.some((part) => bare(part)))) return parkedHere;
  if (parts.some((part) => parked(part) || isParkedName(part))) return parkedHere;
  if (isAll && parts.some((part) => mayParked(part))) return parkedHere;
  // "Name - Parked" may be anything.
  if (parts.includes("parked") && all.every((part) => part === "parked" || bare(part) || isMarket(part))) return parkedHere;
  if (isKnownSeller) return null;
  const about = words(named);
  const traded = parts.map((part) => ({ part, rest: about(part) ? "" : beside(part) })).map(({ part, rest }) => ({ part, seller: rest ? sellerIn(rest) : null, isTrade: (rest !== "" && TRADE.test(rest)) || (rest === "" && !bare(part)) }));
  /** Nothing else stands there but the name, its domain, sellers and their trade. */
  const isOnlyTrade = traded.every(({ part, seller, isTrade }) => bare(part) || seller || isTrade);
  if (isOnlyTrade && traded.some(({ seller }) => seller === "market")) return said(parts.flatMap((part) => about(part)?.at ?? [])[0]);
  // "name.com | Atom": a seller's name that is a word too.
  if (parts.some((part) => bare(part)) && parts.some((part) => WORDS.includes(part)) && parts.every((part) => bare(part) || WORDS.includes(part))) return "unclear";
  const deal = onlyDeal();
  if (deal) return deal;
  // The same words with a question, a denial or something else behind them.
  const open = [`(?:${named}|${thisPlace}) ${sale}(?:\\s*[.!?…].*| for (?:[$€£] ?)?\\d.*)`, ...asked.map((one) => `${one} ?\\?.*`)].map((one) => new RegExp(`^(?:${one})$`));
  const isOpen = parts.some((part) => open.some((one) => one.test(part)));
  if (hasMarket && isOpen) return { own: host };
  // "Parked" is a word for cars too, a host sells domains as well, and a seller can be named for another reason. Beside anything else these say nothing.
  const isWeak = (part: string) => /^(?:parked|geparkt|domains?|domain ?names?)$/.test(beside(part));
  const isSign = traded.some(({ part, seller, isTrade }) => (seller || isWeak(part) ? isOnlyTrade : isTrade));
  // "Name | Expired" says too little, and beside anything else it speaks of that.
  const isLittle = parts.some((part) => STATUS.test(beside(part))) && !parts.some((part) => isOther(part));
  // What is for sale cannot be told: nothing is named, or the address and something else, or a house of its owner.
  const isUnsaid = hasHad("name") || (hasHad("unsaid", "by owner") && (isAll || parts.some((part) => bare(part)))) || (isAll && parts.some((part) => ofName(part) === "buy"))
    || parts.some((part) => new RegExp(`^§ (?:is )?(?:${TO_HAVE})[.!?…]`).test(masked(part)));
  return isOpen || isSign || isFilled || isLittle || isUnsaid || parts.some((part) => deals.get(part) || isGot(part)) || parts.some((part) => speaks(part) || mayParked(part) || ofName(part) === "sale") ? "unclear" : null;
}

/** The domain of the name that an address speaks of: "/zuvaqen.com", "?d=zuvaqen&e=com", "/zuvaqen/com" or "/zuvaqen-com". */
function domainIn(url: URL, labels: string[]): string | undefined {
  const readable = (text: string) => { try { return decodeURIComponent(text).toLowerCase(); } catch { return text.toLowerCase(); } };
  const whole = new RegExp(String.raw`(?<![a-z0-9.-])(?:www\.)?((?:${spelled(labels)})(?:\.[a-z]{2,}){1,2})(?![a-z0-9-])`).exec(readable(`${url.pathname}${url.search}${url.hash}`))?.[1];
  if (whole) return whole;
  const path = url.pathname.split("/").filter(Boolean).map((part) => ({ key: "", value: readable(part) }));
  const query = [...url.searchParams].map(([key, value]) => ({ key: key.toLowerCase(), value: value.toLowerCase() }));
  const ENDS = /^\.?((?:com?|net|org)(?:\.[a-z]{2})?|io|dev|app|ai|in|de|fr|es|eu|uk|us|xyz|info|biz|shop|store|online|site|tech)$/;
  for (const parts of [path, query]) for (const [i, { value }] of parts.entries()) {
    const joined = new RegExp(`^(${spelled(labels)})[-_ ]([a-z]{2,})$`).exec(value);
    if (joined && ENDS.test(joined[2]!)) return `${joined[1]}.${joined[2]}`;
    if (!new RegExp(`^(?:${spelled(labels)})$`).test(value)) continue;
    // Its own field says what it is. Without one, the next part may be the ending.
    const ending = parts.find(({ key }) => /^(?:e|ext|extension|tld|ending|suffix|zone)$/.test(key))?.value.replace(/^\./, "") ?? (/^(?:lang|locale|country|ref|source)/.test(parts[i + 1]?.key ?? "") ? undefined : ENDS.exec(parts[i + 1]?.value ?? "")?.[1]);
    if (ending && /^[a-z]{2,}(?:\.[a-z]{2,})?$/.test(ending)) return `${value}.${ending}`;
  }
  return undefined;
}

/** The strict reading, for a page at another address. "name.com is for sale" there can be news of a firm that uses the name. */
function elsewhere(title: string, url: URL, name: string, labels: string[]): Offer | null {
  const host = hostWithout(url);
  const isMarket = isSeller(host) || speaksOfDomains(host);
  const address = String.raw`(?:www\.)?(?<at>(?:${spelled(labels)})(?:\.[a-z]{2,}){1,2})`;
  const named = `(?:the )?(?:${DOMAIN} )?${address}(?: ${DOMAIN})?`;
  const FORMS: [string, "sale" | "this" | "parked" | "bare"][] = [
    [`${named} (?:${IS})?${SALE}${TAIL}`, "sale"], [`(?:buy|purchase|acquire) (?:the )?${DOMAIN} ${address}`, "sale"],
    // "Domain for sale" alone can be the name of a thing.
    [`${DOMAIN} ${IS}${SALE}${TAIL}`, "sale"], [`(?:(?:ultra-?)?premium domain|(?:premium )?domain name) ${SALE}${TAIL}`, "sale"],
    [`(?:this|the) ${DOMAIN} (?:${IS})?${SALE}${TAIL}`, "this"], ["(?:buy|purchase) this domain(?: name)?", "this"],
    [`${named} is parked`, "parked"], [`(?:(?:this|the) )?${DOMAIN} is parked`, "parked"], [`parked(?: ${DOMAIN})?|domain parking page`, "parked"],
    [`(?:buy|purchase|acquire) ${address}`, isMarket ? "sale" : "bare"], [address, "bare"],
    ...(isMarket ? [[`${DOMAIN} ${SALE}${TAIL}`, "sale"] as [string, "sale"]] : []),
  ];
  const parts = partsOf(title).map(tidy);
  const read = parts.map((part, i) => {
    for (const [words, says] of FORMS) {
      const match = new RegExp(`^(?:${words})$`).exec(part);
      if (match) return { part, says, at: match.groups?.at };
    }
    const sold = isMarket && new RegExp(`^(.+?) (?:${IS})?${SALE}${TAIL}$`).exec(part)?.[1];
    if (sold && sameName(sold, name)) return { part: sold, says: "sale" as const, at: undefined };
    // The name behind something else is that of the site, and so is the host's. In front of something it may be a section, such as "News".
    return (i === 0 && sameName(part, name)) || (i > 0 && (sameName(part, host) || sameName(part, domainLabel(host)))) ? { part, says: "bare" as const, at: undefined } : null;
  });
  // On a market's page nothing else is meant by a whole sentence, whatever stands beside it.
  const known = read.flatMap((r) => r ?? []);
  if (known.length < read.length && !(isMarket && known.some((r) => r.says === "sale" && r.at))) return null;
  const [at, ...others] = new Set(known.flatMap((r) => r.at ?? []));
  if (others.length > 0) return null;
  const isSaid = (...ways: string[]) => known.some((r) => ways.includes(r.says));
  const inUrl = domainIn(url, labels);
  // Elsewhere "this domain" can be that of the page.
  if (at) return isSaid("sale", "this") && (isMarket || known.some((r) => r.says !== "bare" && r.part.includes("domain")) || (inUrl === at && (/domain/i.test(url.href) || isApart(url, at)))) ? { named: at } : null;
  return isSaid("sale", ...(isMarket ? ["this"] : [])) && sameName(known[0]!.part, name) ? (inUrl ? { named: inUrl } : {}) : null;
}
/** The address has the name and the ending in fields of their own, as only a market's has. */
const isApart = (url: URL, at: string): boolean => !url.href.toLowerCase().includes(at);

const readAt = ({ title, url }: { title: string; url: URL }, name: string, labels: string[]): AtHome => {
  if (labels.length === 0) return null;
  const host = hostWithout(url);
  if (!hasLabel(host, labels)) return elsewhere(title, url, name, labels);
  // Deeper on the name's own site it is an article or a product, and at a part of it perhaps a customer's page.
  return host.split(".")[0] === domainLabel(host) && FIRST_PAGE.test(url.pathname) ? atHome(title, host, name, labels) : null;
};
/** `labels` are the spellings of the name that a domain can have. */
export function offerOf(page: { title: string; url: URL }, name: string, labels: string[]): Offer | null {
  const read = readAt(page, name, labels);
  return read === "unclear" ? null : read;
}
/** At the name's own address: the title may offer the domain, or speaks only of the trade in domains. */
export const mayOffer = (page: { title: string; url: URL }, name: string, labels: string[]): boolean => readAt(page, name, labels) === "unclear";
export const MAY_OFFER = "it was not confirmed that somebody uses the name";

/** In a sentence without its end, for the advice and the list of remarks. */
export function offerSaid({ own, named, parked, toLet }: Offer, host: string): string {
  if (own) return parked ? `${own} opens a page that says that the domain is parked` : `${own} opens a page that offers the domain${named ? ` ${named}` : ""}${toLet ? "" : " for sale"}`;
  return `A page on ${host} says that ${named ? `the domain ${named}` : "a domain of this name"} is for sale`;
}
