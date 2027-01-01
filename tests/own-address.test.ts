/**
 * A page at the name's own address that offers the domain, or that the site showed in place of itself, is never a holder of the name; and
 * the card, the headline, the JSON answer and the saved answer never tell of a domain what a page of the same check denies.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { AnswerCache } from "../src/cache.ts";
import { readCom, readTitle } from "../src/com-page.ts";
import { mayOffer, offerOf } from "../src/domain-offer.ts";
import type { DomainFact } from "../src/facts.ts";
import { parseName } from "../src/names.ts";
import { needOf } from "../src/needs.ts";
import { UNSURE } from "../src/page-lines.ts";
import { refusedAt } from "../src/place-rule.ts";
import { loadedPage, missingPage, placePages, webMentions } from "../src/readers.ts";
import type { FullAnswer, StreamLine } from "../src/server.ts";
import { judge } from "../src/verdict.ts";
import { browser, found as chromium, pause } from "./browser.ts";
import { reply, type Sent } from "./helpers.ts";
import { invented } from "./holders.ts";

const COM = "https://zuvaqen.com/";
type Reads = "for sale" | "parked" | "unclear" | "login" | "refused" | "not working" | "no page" | "maintenance" | "error" | "robot check" | "cookies";
/** [what the title is now, which side knew it as an offer or a refusal before the two were put together, the titles]. No row may be lost. */
const TABLE: [now: Reads, knewIt: "2e4abb5" | "3682472" | "both" | "neither", titles: string[]][] = [
  ["for sale", "both", [
    "zuvaqen.com is for sale", "Zuvaqen.com is for sale | HugeDomains", "zuvaqen.com is for sale - Dan.com", "This domain is for sale | Anything", "Zuvaqen - This domain is for sale | HugeDomains",
    "Buy zuvaqen.com | This domain name is for sale · Sedo", "The domain name zuvaqen.com may be for sale. Inquire now! | A Market", "zuvaqen.com is for sale | More at zuvaqen.io?", "Buy this domain | Sedo",
    "Zuvaqen.io is for sale", "zuvaqen.com for sale", "This domain is for sale!", "Zuvaqen.com domain name is for sale", "This domain may be for sale",
  ]],
  ["for sale", "2e4abb5", [
    "Zuvaqen - Premium domain broker service", "Zuvaqen | Premium Domain Broker Service", "Zuvaqen | Domain broker", "Zuvaqen.com | Name broker", "Zuvaqen - Premium domain", "Zuvaqen.com - Premium Domain",
    "Zuvaqen - Premium domain name for sale", "zuvaqen.com for sale? | HugeDomains", "zuvaqen.com is for sale? | HugeDomains", "zuvaqen.com is for sale... | HugeDomains", "zuvaqen.com is for sale...",
    "Zuvaqen.com is for sale, says its founder", "News: zuvaqen.com is for sale", "Domain for sale", "Zuvaqen - Domain for sale", "Domain for sale | Zuvaqen", "Domain for sale: Zuvaqen", "Domain name for sale | Zuvaqen",
    "Domain for sale | Sedo", "Buy zuvaqen.com", "Buy zuvaqen.com | Dan.com", "Zuvaqen - Domain name for sale", "Zuvaqen - Domain Name For Sale | DAN.COM", "Zuvaqen - Domain name for sale | Sedo",
    "Aftermarket.com | Zuvaqen.com is for sale", "Afternic | zuvaqen.com is for sale", "Zuvaqen Lamps | zuvaqen.com is for sale", "News | This domain is for sale | X", "Zuvaqen.io is for sale | HugeDomains",
    "Zuvaqen.io | This domain is for sale | X", "zuvaqen.com is for sale, says its founder", "This domain name is available", "Zuvaqen, a premium domain for sale", "Domain name available", "Domain available",
    "Zuvaqen.com may be available", "zuvaqen.com is available", "Get this domain", "Own this domain", "Make an offer", "Zuvaqen - Make an offer", "Zuvaqen - Make an offer on this domain", "Inquire about this domain",
    "Enquire about zuvaqen.com", "zuvaqen.com - Ultra-Premium Domain for Sale", "Domain zuvaqen.com steht zum Verkauf", "Domain steht zum Verkauf", "Die Domain zuvaqen.com ist zu verkaufen", "Domaine à vendre", "Dominio en venta",
  ]],
  ["for sale", "2e4abb5", ["zuvaqen.com is for sale?"]],
  // Clear by the question, or by a market that is named beside the name.
  ["for sale", "neither", [
    "Is zuvaqen.com for sale?", "Is zuvaqen.com for sale? | HugeDomains", "Is this domain for sale?", "Is the domain zuvaqen.com still available?", "Want to buy zuvaqen.com?", "Interested in this domain?", "Ist zuvaqen.com zu verkaufen?",
    "Steht diese Domain zum Verkauf?", "Le domaine zuvaqen.com est-il à vendre ?", "¿Está zuvaqen.com en venta?", "Zuvaqen | NameBrokers", "Zuvaqen - Sedo", "Zuvaqen at Sedo", "Zuvaqen | Dan.com", "zuvaqen.com - Afternic", "Zuvaqen | Sedo GmbH",
    "zuvaqen.com domain name | HugeDomains", "Zuvaqen - Premium domains | Sedo",
    "Buy Zuvaqen | Dan.com", "This website is for sale!", "This site is for sale", "This web site may be for sale", "This website is for sale | Zuvaqen", "Zuvaqen - This website is for sale", "This name is for sale",
    "Diese Domain steht zum Verkauf", "zuvaqen.com zu verkaufen", "Diese Website steht zum Verkauf", "Le nom de domaine zuvaqen.com est à vendre", "Ce site est à vendre", "El dominio zuvaqen.com está en venta",
    "Este sitio está en venta",
  ]],
  // The address or the name itself is for sale, lease or rent, and nothing else is.
  ["for sale", "neither", [
    "FOR SALE: Zuvaqen.com", "For Sale - Zuvaqen.com", "zuvaqen.com - Domain Name for Sale by Owner", "For sale: Zuvaqen", "Zuvaqen for sale", "Zuvaqen is for sale", "Zuvaqen | For sale", "ZUVAQEN.COM | FOR SALE",
    "For rent: zuvaqen.com", "zuvaqen.com - To let", "zuvaqen.com to rent", "For sale zuvaqen.com", "For sale or lease: zuvaqen.com", "zuvaqen.com now for sale", "Zuvaqen.com for sale by owner", "For sale: www.zuvaqen.com",
    "For Sale: Zuvaqen.com - $5,000", "For sale: zuvaqen.com | Contact us", "For sale: Zuvaqen.com | Make an offer", "Zuvaqen for lease", "Zuvaqen - for rent", "For lease: Zuvaqen", "zuvaqen.com | Zu verkaufen",
    "Zu verkaufen: zuvaqen.com", "zuvaqen.com - À vendre", "À louer : zuvaqen.com", "Se vende zuvaqen.com", "zuvaqen.com - en alquiler", "Zuvaqen for sale?", "For sale: zuvaqen.com | Sedo",
  ]],
  // For sale is something, and nothing says what.
  ["unclear", "neither", [
    "For sale", "Zuvaqen - For sale by owner", "Zuvaqen for sale | Lamps", "zuvaqen.com | For sale | Vintage guitars", "Buy Zuvaqen",
    "Zuvaqen is for sale. Beware of fraud", "Zuvaqen for sale at the best price",
  ]],
  // The whole address, and beside it only words of a deal: nothing says what the site is or does.
  ["for sale", "neither", [
    "Zuvaqen.com - Buy Now", "Zuvaqen.com - Make Offer", "Zuvaqen.com available for acquisition", "Zuvaqen.com te koop", "Domínio à venda: zuvaqen.com", "Zuvaqen.com in vendita", "Purchase Zuvaqen.com today",
    "Zuvaqen.com - For sale by owner", "zuvaqen.com for rent by owner", "Zuvaqen.com - Buy it now", "Zuvaqen.com - Buy Now | GoDaddy", "zuvaqen.com | Buy now at Sedo", "Zuvaqen.com - Buy now for $5,000", "Make an offer today: zuvaqen.com",
    "Zuvaqen.com - Make us an offer", "Zuvaqen.com available for purchase today", "Zuvaqen.com available now", "Zuvaqen.com - Accepting offers", "Zuvaqen.com - Lease now", "Thank you for your interest in zuvaqen.com. Buy now",
    "zuvaqen.com is offered for sale", "Jetzt kaufen: zuvaqen.com", "Zuvaqen.com - Achetez maintenant", "Zuvaqen.com - Compre ahora", "Zuvaqen.com - Acquista ora", "Zuvaqen.com all'asta", "Zuvaqen.com in affitto", "Zuvaqen.com - Vende-se",
    "Zuvaqen.com - Doe een bod", "Zuvaqen.com te huur",
  ]],
  ["unclear", "neither", [
    "Zuvaqen.com - Price", "Zuvaqen.com - Inquire now", "Zuvaqen.com has been sold", "Buy now at zuvaqen.com", "Buy and sell at zuvaqen.com", "Zuvaqen.com - Contact the owner", "Zuvaqen.com - Great offers today", "Zuvaqen.com - Prijs op aanvraag",
  ]],
  // Two words of a deal beside the name: a real trade as often as an offer.
  ["unclear", "neither", [
    "Zuvaqen.com - Buy & Sell", "Zuvaqen.com – Compra venta", "Zuvaqen.com - Compra y venta", "Zuvaqen.com - Compra e venda", "Zuvaqen.com - Buy or Rent", "Zuvaqen.com - Rent or Buy", "Zuvaqen.com - For Sale & For Rent",
    "Zuvaqen.com - An- und Verkauf", "Zuvaqen.com - Achat et vente", "Zuvaqen.com - Koop en verkoop", "Zuvaqen.com - Buy + Sell", "Zuvaqen.com - Buy/Sell", "Zuvaqen.com - Buy or lease", "Buy & Sell | Zuvaqen.com", "Buy & sell zuvaqen.com",
    "Zuvaqen - Buy & Sell", "Zuvaqen – Compra venta", "Zuvaqen | An- und Verkauf", "An- und Verkauf Zuvaqen", "Zuvaqen - Achat et vente", "Zuvaqen - Koop en verkoop", "Zuvaqen - Buy or Rent", "Zuvaqen - For Sale & For Rent",
  ]],
  ["for sale", "neither", [
    "Zuvaqen.com - Buy or lease this domain", "Buy or lease this domain", "Buy or lease zuvaqen.com", "zuvaqen.com is for sale or lease",
    "“Zuvaqen.com” is for sale", "‘zuvaqen.com’ is for sale", "«zuvaqen.com» is for sale", "»zuvaqen.com« is for sale", "„Zuvaqen.com“ is for sale", "\"zuvaqen.com\" is for sale", "'zuvaqen.com' is for sale | Sedo", "“Zuvaqen” is for sale",
    "zuvaqen.com has been listed for sale", "zuvaqen.com is listed for sale", "zuvaqen.com could be yours", "Zuvaqen.com - Lease to own from $49/month", "Zuvaqen.com $2,500 OBO", "Zuvaqen.com BIN $1,999",
    "zuvaqen.com 域名出售", "zuvaqen.com域名出售", "zuvaqen.com 出售", "zuvaqen.com - 域名转让", "此域名出售", "此域名 zuvaqen.com 出售", "zuvaqen.com ドメイン販売", "zuvaqen.com 売ります", "Домен zuvaqen.com продаётся", "zuvaqen.com продается",
    "Купить домен zuvaqen.com", "Zuvaqen – домен продается", "zuvaqen.com - domena na sprzedaż", "Domena zuvaqen.com na sprzedaż", "zuvaqen.com satılık alan adı", "zuvaqen.com satılık", "zuvaqen.com - till salu", "zuvaqen.com til salg",
  ]],
  ["unclear", "neither", [
    "zuvaqen.com | Epik", "zuvaqen.com | Atom", "Zuvaqen has been listed for sale", "Zuvaqen - 域名出售", "Zuvaqen - Купить домен", "此域名 zuvaqen.com",
  ]],
  // One domain as the thing, and a deal, in any order.
  ["for sale", "neither", [
    "Zuvaqen Domain Name For Sale", "The domain Zuvaqen may be for sale", "Zuvaqen - Lease this domain", "Lease this domain name", "Zuvaqen | Rent this domain", "For sale: the domain Zuvaqen", "Zuvaqen domain | Available",
    "Domain Zuvaqen - zu verkaufen", "Zuvaqen - Domain auction", "Zuvaqen - Domain for lease", "Zuvaqen | Domain available for rent", "Bid on this domain | Zuvaqen",
    "Zuvaqen: this great brandable domain could be yours. Buy now", "Zuvaqen - Make us an offer for this domain", "The Zuvaqen domain name is available", "Zuvaqen domain is up for auction", "Zuvaqen.com for lease",
    "Lease zuvaqen.com", "zuvaqen.com is available for rent", "Is the domain Zuvaqen for sale?", "Zuvaqen - Diese Domain mieten", "Zuvaqen - Domain zu verkaufen", "Zuvaqen | Louer ce nom de domaine",
    "Zuvaqen - Alquilar este dominio", "Domain sale | Zuvaqen", "Offers for the domain Zuvaqen", "Zuvaqen Domain Name For Sale | Fine lamps", "The domain name Zuvaqen is offered by its owner",
    "Domain Zuvaqen for sale (USD 5,000)",
  ]],
  ["parked", "neither", [
    "zuvaqen.com - zuvaqen Resources and Information.", "zuvaqen.com -\u00a0zuvaqen Resources and Information.", "zuvaqen.com -&nbsp;zuvaqen Resources and Information.", "zuvaqen.com - Resources and Information",
    "zuvaqen.com | Resources & Information", "zuvaqen.com - Informationen zum Thema zuvaqen.", "zuvaqen.com - Ressources et information concernant zuvaqen", "zuvaqen.com - Recursos e información de zuvaqen",
  ]],
  // Too little to say who is there.
  ["unclear", "neither", [
    "Get Zuvaqen.com", "Get zuvaqen.com today", "Own zuvaqen.com", "Zuvaqen is available", "Zuvaqen is available!", "Zuvaqen available", "Zuvaqen - Available", "Zuvaqen may be available", "Zuvaqen is now available",
    "Zuvaqen - Expired", "Zuvaqen expired", "Expired", "zuvaqen.com has expired", "The domain zuvaqen.com has expired", "Zuvaqen ist verfügbar", "Zuvaqen - abgelaufen", "Buy a domain at Zuvaqen",
    "Zuvaqen: buy your domain name here", "Zuvaqen - Domain auctions", "Zuvaqen - Domain auction platform", "The domain Zuvaqen is for sale. Beware of fraud", "Zuvaqen Resources and Information", "Zuvaqen - Domaine à louer",
    "Zuvaqen - Lease a domain",
  ]],
  ["parked", "both", [
    "zuvaqen.com - parked", "Zuvaqen.com is parked", "Parked domain", "Domain parking page",
  ]],
  ["parked", "2e4abb5", [
    "Zuvaqen - Domain parking", "Zuvaqen - Parked domain", "Domain parked", "Parking page", "Zuvaqen.com | parking page", "Parked at Loopia", "Registered at Namecheap.com", "This domain has been registered", "Web parking",
    "Website is parked", "Parked free, courtesy of a registrar", "Parked free, courtesy of GoDaddy.com", "zuvaqen.com - Parked Free, courtesy of GoDaddy.com",
  ]],
  ["parked", "3682472", [
    "Parked",
  ]],
  ["parked", "neither", [
    "Domain zuvaqen.com ist geparkt", "Diese Domain ist geparkt", "Zuvaqen registered at Namecheap.com", "This domain is registered at Dynadot.com", "zuvaqen.com is parked free, courtesy of GoDaddy.com",
    "Zuvaqen is parked free, courtesy of GoDaddy.com",
  ]],
  ["unclear", "2e4abb5", [
    "zuvaqen.com is for sale? Beware of fraud", "zuvaqen.com is for sale. Beware of fraud", "zuvaqen.com is for sale! Not true", "Zuvaqen.com is for sale for $2 million after a bad year",
    "Zuvaqen: Domain for Sale (a novel)", "zuvaqen.com is for sale. Beware of fraud | Lamps", "Kestrel, a premium domain for sale",
  ]],
  // Only a sign of the trade in domains.
  ["unclear", "neither", [
    "Zuvaqen - Domain Brokers", "Zuvaqen Domain Brokers", "Zuvaqen: domain broker services for buyers", "Zuvaqen - Domain broker in London", "Zuvaqen | Name brokers", "Zuvaqen - Premium domains", "Zuvaqen - Parked", "Parked | Zuvaqen",
    "Zuvaqen Parked", "Zuvaqen - geparkt", "Zuvaqen - Domain names for sale", "Zuvaqen: Buy and sell domain names", "Zuvaqen - Buy domain names", "Zuvaqen: buy premium domain names", "Zuvaqen - Domain marketplace", "Zuvaqen | GoDaddy",
    "Zuvaqen | BestDomains", "Zuvaqen Domains", "Domain brokers", "Zuvaqen - Domain investor", "Zuvaqen - Brandable domain names", "Zuvaqen | Domainhandel", "Zuvaqen | Courtier en noms de domaine", "Zuvaqen - Dominios premium",
    "Is zuvaqen.com for sale? No", "zuvaqen.com domain name", "Zuvaqen | Fine names | Premium domains",
    
  ]],
  ["login", "both", [
    "Log in", "Sign in | Zuvaqen", "Sign in to Zuvaqen", "Login - Zuvaqen", "Zuvaqen Account | Sign in",
  ]],
  ["login", "2e4abb5", [
    "Zuvaqen | Login", "Zuvaqen - Log in", "Zuvaqen - Sign in", "Zuvaqen: Login", "Zuvaqen | Sign in or create an account",
  ]],
  ["login", "neither", [
    "Anmelden", "Zuvaqen | Anmelden", "Einloggen", "Connexion", "Se connecter", "Iniciar sesión",
  ]],
  ["refused", "both", [
    "Access denied", "403 Forbidden", "Forbidden", "Error 403", "Error 403 (Forbidden)", "Access denied | zuvaqen.com used Cloudflare to restrict access",
  ]],
  ["refused", "2e4abb5", [
    "Denied", "403", "Error 403 (Forbidden)!!1", "Zuvaqen | Access denied", "Zuvaqen: Access denied", "Zuvaqen - 403 Forbidden", "Zuvaqen | Error 403", "zuvaqen.com | 1020: Access denied",
  ]],
  ["login", "neither", [
    "Password Protected Store – Zuvaqen", "Zuvaqen Login", "Zuvaqen Sign In", "Zuvaqen.com Login", "Zuvaqen: password protected",
    "Zuvaqen Client Portal Login", "Zuvaqen Customer Login", "Zuvaqen | Customer Login", "Client Portal Login | Zuvaqen",
  ]],
  ["refused", "neither", [
    "Zuvaqen is not available in your country", "zuvaqen.com is not available in your country", "This site is not available in your region",
    "Sorry, Zuvaqen is not available in your region", "Sorry, this site is not available in your region", "Zuvaqen – Unsupported region",
  ]],
  ["refused", "neither", [
    "Zugriff verweigert", "Accès refusé", "Accès interdit", "Acceso denegado",
  ]],
  ["not working", "both", [
    "502 Bad Gateway", "503 Service Unavailable", "503 Service Temporarily Unavailable", "Service Unavailable", "500 Internal Server Error", "Internal Server Error", "504 Gateway Time-out", "Error 503",
  ]],
  ["not working", "2e4abb5", [
    "zuvaqen.com | 522: Connection timed out", "Zuvaqen | 522: Connection timed out", "522: Connection timed out", "zuvaqen.com | 521: Web server is down", "zuvaqen.com | 520: Web server is returning an unknown error",
    "zuvaqen.com | 525: SSL handshake failed", "503", "Site temporarily unavailable", "Zuvaqen | Service Unavailable",
  ]],
  ["not working", "neither", [
    "Error 1015", "Connection timed out", "This site can’t be reached", "Dienst nicht verfügbar", "Service indisponible", "Servicio no disponible",
  ]],
  ["no page", "2e4abb5", [
    "404 Not Found", "404", "Error 404", "Page not found", "Zuvaqen | Page not found", "Zuvaqen - 404 Not Found", "Page not found | Zuvaqen", "404 - Page not found", "Not found",
  ]],
  ["no page", "neither", [
    "Seite nicht gefunden", "Page introuvable", "Página no encontrada", "Fehler 404", "Erreur 404",
  ]],
  ["maintenance", "2e4abb5", [
    "Maintenance", "Site under maintenance", "Zuvaqen | Down for maintenance", "Zuvaqen is currently undergoing scheduled maintenance",
  ]],
  ["maintenance", "neither", [
    "Wartungsarbeiten", "Wartungsmodus", "En maintenance", "Site en maintenance", "En mantenimiento",
  ]],
  ["error", "2e4abb5", [
    "Account Suspended", "Zuvaqen | Account Suspended", "Website suspended", "Website expired", "Domain expired", "Error",
  ]],
  ["error", "neither", [
    "This account has been suspended", "Konto gesperrt", "Compte suspendu", "Cuenta suspendida",
  ]],
  ["robot check", "both", [
    "Just a moment...", "Attention Required! | Cloudflare", "Are you a robot?", "Please wait...", "Please confirm that you are human", "Client Challenge",
  ]],
  ["robot check", "2e4abb5", [
    "Zuvaqen | Just a moment...", "Robot or human?", "Zuvaqen | Robot or human?",
  ]],
  ["cookies", "3682472", [
    "We value your privacy", "Cookie consent", "This website uses cookies",
  ]],
  ["cookies", "neither", [
    "Zuvaqen | We value your privacy",
  ]],
];
/** Shops, firms and news with such words in the title. "Zuvaqen: lamps - Sign in" was read as a page to sign in, and is a shop of that name. */
const STAY = [
  "Buy & Sell Used Cars | Zuvaqen", "Zuvaqen | Buy & Sell Online", "Zuvaqen: homes for sale", "Zuvaqen.com | Buy & Sell Homes", "Zuvaqen: An- und Verkauf von Gold", "Zuvaqen | Buy, Sell, Trade", "Zuvaqen Sales & Lettings",
  "Zuvaqen Atom Models", "Zuvaqen | Atom", "zuvaqen.com | Atom feeds", "zuvaqen.com | Dan Miller", "Zuvaqen – Sorry, the band", "Sorry | Zuvaqen", "Zuvaqen Client Portal", "Zuvaqen: Customer login for shops", "Zuvaqen | Unsupported regions of the world",
  "Zuvaqen - satılık daire", "Zuvaqen – продажа квартир", "zuvaqen.com - satılık daire", "zuvaqen.com - 二手车出售", "Zuvaqen 出售", "Zuvaqen | Купить домен | Хостинг", "zuvaqen.com - 此域名不出售", "zuvaqen.com - Bilar till salu",
  "“Zuvaqen” lamps for sale", "Zuvaqen could be yours", "Zuvaqen.com BIN lookup", "Zuvaqen.com - from $5/month", "Zuvaqen.com - Sale of the month", "Zuvaqen.com | Rent to Own Furniture",
  "Zuvaqen - Buy now, pay later", "Zuvaqen | Buy shoes online", "Zuvaqen.com - Make great offers to your customers", "Zuvaqen: sale now on", "Zuvaqen - Winter sale", "Zuvaqen Login Systems", "Zuvaqen.com - Buy now, pay later",
  "Zuvaqen.com | Buy shoes online", "Zuvaqen.com: sale now on", "Zuvaqen.com - Winter sale", "Zuvaqen.com Rentals", "Zuvaqen.com is not available for purchase", "Zuvaqen.com | Buy tickets", "Zuvaqen.com - Price comparison", "Zuvaqen.com - Contact us",
  "Zuvaqen.com: huizen te koop", "Zuvaqen.com - Imóveis à venda", "Zuvaqen.com: case in vendita", "Zuvaqen - Password protected notes", "Zuvaqen Password Protected Folders", "Zuvaqen is available in your country", "Zuvaqen Login and access systems",
  "Zuvaqen.com - Cars for sale", "Zuvaqen.com: homes for rent", "Zuvaqen: boats for lease", "Zuvaqen.com cars for sale", "For sale: Zuvaqen lamps", "Zuvaqen lamps for sale", "Cars for sale | zuvaqen.com",
  "Cars for sale - Zuvaqen", "For sale: vintage guitars | Zuvaqen", "For rent: villas by zuvaqen.com", "Zuvaqen.com for sale signs", "Zuvaqen - Business for sale", "Zuvaqen.com - Sale", "Zuvaqen.com Summer Sale",
  "Zuvaqen is not for sale", "Zuvaqen - Wohnungen zu vermieten", "Zuvaqen.com - Appartements à louer", "Zuvaqen.com: pisos en alquiler", "Homes for sale by owner - Zuvaqen", "Zuvaqen.com | Houses for sale and rent",
  "“Zuvaqen.com for sale”",
  "Zuvaqen: real estate for sale", "Zuvaqen Resources", "Zuvaqen - Lease a car", "Zuvaqen - Get the app", "Zuvaqen is available on iOS and Android", "Zuvaqen - Domain registration and hosting", "Welcome to zuvaqen.com",
  "Get Zuvaqen", "Get Zuvaqen for Windows", "Zuvaqen | Now available on Steam", "Zuvaqen - Available in stores", "Zuvaqen: resources and information for patients", "Zuvaqen - Resources", "Zuvaqen Information",
  "zuvaqen.com - Information for teachers", "Zuvaqen - Expired food tracker", "Zuvaqen: expired medicine", "Zuvaqen - Public domain books for sale", "Zuvaqen: domain model available", "Zuvaqen | Domain experts | Available",
  "Zuvaqen - Our domain is lamps", "Zuvaqen: lamps | For sale", "Zuvaqen - domain knowledge for sale teams", "Zuvaqen: Domain hosting offers", "Zuvaqen: time domain analysis", "Zuvaqen Auctions", "Zuvaqen Leasing",
  "Zuvaqen - Rent a car", "Zuvaqen | Villas for rent", "Zuvaqen Offers", "Zuvaqen - Sale", "Zuvaqen: frequency domain filters for sale", "Domaine de Zuvaqen | Vente de vins", "Domaine Zuvaqen - location de salles",
  "Le Domaine de Zuvaqen à vendre en Provence", "Zuvaqen: how to buy a domain", "Zuvaqen - Domain experts available", "Get your lamps at zuvaqen.com", "Zuvaqen: your domain of knowledge",
  "Zuvaqen - Protein domain database available", "Zuvaqen | Available rooms", "Shop zuvaqen.com", "Zuvaqen: domain name generator", "Zuvaqen - Sign up for our offer",
  "Zuvaqen | Fine lamps", "Zuvaqen Park", "Zuvaqen - Parking garages", "Zuvaqen: car for sale listings", "Zuvaqen Premium", "Zuvaqen | Insurance brokers", "Zuvaqen - domain-driven design tools",
  "Zuvaqen Parking", "Zuvaqen - Parked cars app", "Zuvaqen | Dan", "Zuvaqen - Atom package", "Zuvaqen | Network Solutions", "Zuvaqen - Media Options", "Zuvaqen Premium Coffee", "Zuvaqen | Public domain", "Zuvaqen: protein domains",
  "Zuvaqen | Real estate brokers", "Zuvaqen: message broker", "Zuvaqen Marketplace", "Zuvaqen - Subdomains explained", "Zuvaqen: a Sedo alternative", "Zuvaqen | Fine lamps | Parked", "Zuvaqen | Domaine de la Loire", "Want to buy lamps? Zuvaqen",
  "Zuvaqen Insurance Brokers", "Zuvaqen - Broker service for freight",
  "Zuvaqen Domain Registration and Hosting", "Zuvaqen - Domain monitoring", "Zuvaqen | Public Domain Books", "Zuvaqen - Homes for sale",
  "Zuvaqen | Estate Sales", "Zuvaqen - Point of Sale software", "Zuvaqen Summer Sale", "Zuvaqen - Used cars for sale", 
  "Zuvaqen - Parked car finder", "Zuvaqen: domain-driven design tools", "Zuvaqen - The domain expert", "Every lamp on zuvaqen.com is for sale", "Every lamp of Zuvaqen for sale",
  "Zuvaqen lamps | for sale", "zuvaqen.com is not for sale", "The domain zuvaqen.com is not for sale", "zuvaqen.com is no longer for sale", "“zuvaqen.com is for sale”",
  "Zuvaqen.com is for sale after ten years", "Buy Zuvaqen lamps", "zuvaqen.com is parked outside", "Every lamp on zuvaqen.com is for sale | Lamps", 
  "zuvaqen.com is not for sale | Lamps", "Zuvaqen Homes: this website is for sale by owners of homes", "Zuvaqen | Make an offer | Vintage guitars", "Make an offer | Zuvaqen Guitars", "Zuvaqen: Häuser zu verkaufen",
  "Zuvaqen - maisons à vendre", "Zuvaqen: casas en venta", "Zuvaqen Parking: free parking in town", "Zuvaqen - Free parking for shops", "Tidepool: Domain expertise for biology", "Zuvaqen: Domain expertise for biology",
  "Zuvaqen", "Zuvaqen: garden tools", "Zuvaqen - Domain names, hosting and email", "Zuvaqen Realty: homes for sale", "Zuvaqen Auctions | Make an offer",
  "Offers | Zuvaqen", "Zuvaqen Marketplace: websites for sale", "Zuvaqen: buy and sell websites", "Zuvaqen Captcha", "Zuvaqen 404", "Zuvaqen Login systems", "Login systems by Zuvaqen", "Zuvaqen Boat Maintenance",
  "Moment - a watch", "Security checklist", "404 Media", "500px", "Error Bars by Zuvaqen", "The Forbidden City", "Zuvaqen: 404 errors explained", "Zuvaqen: how to fix error 522",
  "Zuvaqen Timeouts | Connection timed out explained", "Zuvaqen: lamps - Sign in",
];
/** What the search's side says of a title, in the words of the .com page. */
function searched(title: string, name = "Zuvaqen", host = "zuvaqen.com"): Reads | null {
  const [page, labels] = [{ title, url: new URL(`https://${host}/`) }, [name.toLowerCase()]];
  const offer = offerOf(page, name, labels);
  if (offer) return offer.parked ? "parked" : "for sale";
  if (mayOffer(page, name, labels)) return "unclear";
  const instead = refusedAt(title, name, host);
  return instead && ({ failing: "not working", suspended: "error" } as Record<string, Reads>)[instead.kind] || (instead?.kind as Reads | undefined) || null;
}
const opened = (title: string, name = "Zuvaqen", domain = "zuvaqen.com", url = `https://${domain}/`) => readTitle({ title, url, status: 200 }, domain, name);

const open: { close(): void }[] = [];
after(() => open.forEach((w) => w.close()));
const ROOMY = { limits: { daily: 1000, event: 1000, visitor: 1000 }, gate: { atOnce: 5, balance: 100_000 } };
type State = "free" | "held" | "unknown" | "nothing";
interface World { name?: string; query?: string; results?: object[]; state?: State; com?: unknown; more?: (s: Sent) => unknown }
const loaded = (title: string, url = COM, status = 200) => reply(200, { success: true, data: { markdown: "", metadata: { statusCode: status, title, url } } });
const isCom = (s: Sent) => /^https:\/\/[\w-]+\.com\/$/.test(s.body?.url ?? "");
const isWeb = (s: Sent) => /company, product or app$/.test(s.body?.query ?? "");
const isKind = (s: Sent) => /^"[^"]+" (?!company, product or app$)./.test(s.body?.query ?? "") && !s.body?.includeDomains && !s.body?.include_domains;
/** `state` is what the registrar says of zuvaqen.com. Every other domain is free. */
const registrar = (s: Sent, state: State) => (state === "nothing" ? reply(500, null) : reply(200, { results: (s.body.domains as string[]).flatMap((domain) =>
  (domain !== "zuvaqen.com" || state === "free" ? [{ domain, available: true, price: 10, renewalPrice: 12, years: 1, premium: false }] : state === "held" ? [{ domain, available: false }] : [])) }));
async function world({ results = [], state = "free", com = reply(500, null), more }: World, cache?: AnswerCache) {
  const w = await invented({ ...ROOMY, ...(cache && { cache }), override: (s) => more?.(s) ?? (isCom(s) ? com : isWeb(s) ? reply(200, { results }) : s.route_id.startsWith("vercel") ? registrar(s, state) : undefined) });
  open.push(w);
  return w;
}
/** What stands on the page when the stream has ended. */
function atEnd(lines: StreamLine[]): FullAnswer {
  let answer = lines.flatMap((l) => (l.type === "done" ? [l.answer] : []))[0] as FullAnswer;
  for (const line of lines.slice(lines.findIndex((l) => l.type === "done"))) {
    if (line.type === "domains") {
      const { checks: { domains }, followUps: { variants } } = answer;
      answer = { ...answer, checks: { ...answer.checks, domains: domains.state === "answered" ? { ...domains, facts: { ...domains.facts, domains: line.domains } } : domains },
        followUps: { ...answer.followUps, variants: variants?.state === "answered" ? { ...variants, free: line.longer } : variants }, ...(line.verdict && { verdict: line.verdict }) };
    }
    if (line.type === "com") answer = { ...answer, verdict: line.verdict, followUps: { ...answer.followUps, com: line.result } };
    if (line.type === "uk" || line.type === "lei" || line.type === "registry") {
      answer = { ...answer, ...(line.verdict && { verdict: line.verdict }), ...(line.check && { checks: { ...answer.checks, legal: line.check } }), followUps: { ...answer.followUps, [line.type]: line.result } };
    }
    if (line.type === "kind") answer = { ...answer, verdict: line.verdict, followUps: { ...answer.followUps, kindAsked: line.result } };
  }
  return answer;
}
const domainsIn = (answer: FullAnswer): DomainFact[] => (answer.checks.domains.state === "answered" ? answer.checks.domains.facts.domains : []);
const at = (answer: FullAnswer, domain = "zuvaqen.com") => domainsIn(answer).find((d) => d.domain === domain);
const texts = (answer: FullAnswer) => answer.verdict.reasons.map((r) => r.text);
const whoOf = (answer: FullAnswer) => answer.verdict.lines.who.map((piece) => (typeof piece === "string" ? piece : piece.text)).join("");
const NONE = /no page with exactly this name (?:was )?found(?! on |, apart from| by this search)|nobody with exactly this name|no exact page found(?!, apart from)/i;
/** The same check streamed, not streamed and from the saved answers. Whatever it is, the parts of one answer agree. */
async function threeWays(given: World, look: (answer: FullAnswer, how: string) => void): Promise<number> {
  const query = `name=${encodeURIComponent(given.name ?? "Zuvaqen")}${given.query ?? ""}`;
  const json = async (w: Awaited<ReturnType<typeof world>>) => (await (await fetch(`${w.base}/api/check?${query}`, { headers: { "x-visitor": "203.0.113.9" } })).json()) as FullAnswer;
  const first = await world(given, new AnswerCache());
  const streamed = atEnd((await first.check(query)).lines);
  const paid = first.paid().length;
  const ways: [string, FullAnswer][] = [["streamed", streamed], ["not streamed", await json(await world(given))], ["saved", atEnd((await first.check(query)).lines)], ["saved, not streamed", await json(first)]];
  for (const [how, answer] of ways) {
    const { verdict } = answer;
    for (const d of domainsIn(answer)) {
      assert.equal(d.price !== undefined, d.state === "free", `${how}: ${d.domain}, a price only for one that can be registered`);
      if (verdict.offered?.[d.domain] || d.offered) assert.notEqual(d.state, "free", `${how}: ${d.domain} is offered`);
      if (d.state !== "free") assert.doesNotMatch(JSON.stringify(verdict), new RegExp(`(?<![\\w.-])${d.domain.replace(".", "\\.")}(?: and [\\w.]+)? can be registered`), how);
      if (d.state === "unsure" && d.offered) assert.equal(verdict.offered?.[d.domain], d.offered, `${how}: the list and the card say the same`);
    }
    assert.doesNotMatch(JSON.stringify([verdict, answer.followUps.com]), /name is (?:still )?(?:free|available|unused)/i, how);
    assert.deepEqual([verdict.line, verdict.advice, texts(answer), at(answer)], [streamed.verdict.line, streamed.verdict.advice, texts(streamed), at(streamed)], how);
    assert.equal(judge(answer).line, verdict.line, `${how}: judged again it is the same`);
    look(answer, how);
  }
  return paid;
}
const APART = { title: "Zuvaqen.com is for sale | HugeDomains", url: "https://www.hugedomains.com/domain_profile.cfm?d=zuvaqen&e=com" };
const UNNAMED = { title: "Zuvaqen - Domain name for sale | Sedo", url: "https://sedo.com/offer/4711" };
/** The name stands behind the signs that are shown. */
const LATE = { title: `${"Lamps by hand, ".repeat(12)}Zuvaqen`, url: "https://lamps.example/zq" };
const SHOP = { title: "Zuvaqen: lamps", url: COM };
const WHICH = "not certain: a page offers a domain of this name for sale";

test("OA1 every title that one of the two sides knew as an offer or a refusal is one at the own address, found by a search or opened by us", () => {
  for (const [now, , titles] of TABLE) for (const title of titles) assert.deepEqual([searched(title), opened(title)], [now, now], title);
  assert.ok(TABLE.flatMap(([, knewIt, titles]) => (knewIt === "neither" ? [] : titles)).length >= 160, "none was taken out");
});

test("OA2 a shop, a firm or news with such words in the title stays what it is, in both places", () => {
  for (const title of STAY) assert.deepEqual([searched(title), opened(title)], [null, "title"], title);
  // A name that is itself such a word.
  for (const [name, title] of [["Forbidden", "Forbidden"], ["Not Found", "Not Found"], ["Timed Out", "Timed Out"], ["Suspended", "Suspended - a game"], ["Parked", "Parked"], ["Parked", "Parked - Parking for shops"], ["Make an Offer", "Make an offer"], ["Access Denied", "Access Denied | Band"], ["BestDomains", "BestDomains"], ["Expired", "Expired"], ["Available", "Available"], ["Domain", "Domain | Homes for sale"], ["Resources", "Resources and Information"]] as const) {
    const label = name.toLowerCase().replaceAll(" ", "");
    assert.deepEqual([searched(title, name, `${label}.com`), opened(title, name, `${label}.com`)], [null, "title"], name);
  }
});

test("OA13 a sign of the trade in domains is neither a holder nor a denial, an offer is an offer, and the address is taken: found by a search at any ending, and opened by us", async () => {
  const OPEN = "it was not confirmed that somebody uses the name";
  /** No part of the answer denies the page, names it as a holder, or says that this address can be had. */
  const fits = (answer: FullAnswer, own: string, said: string) => {
    const { verdict, followUps } = answer;
    const words = JSON.stringify([verdict, followUps.com]);
    assert.doesNotMatch(words, new RegExp(`(?<![\\w.-])${own.replace(".", "\\.")}(?: and [\\w.]+)? (?:can be registered|has a website)|website ${own.replace(".", "\\.")} has|this name in its title`), said);
    assert.equal(verdict.advice, "Look closer", said);
    const now = at(answer, own);
    assert.ok(now === undefined || (now.state !== "free" && now.price === undefined), said);
  };
  for (const [title, isOffer] of [["Zuvaqen - Domain Brokers", false], ["Zuvaqen - Premium domains", false], ["Zuvaqen - Parked", false], ["Zuvaqen | NameBrokers", true], ["Is zuvaqen.com for sale? | HugeDomains", true],
    ["Zuvaqen Domain Name For Sale", true], ["FOR SALE: Zuvaqen.com", true], ["Zuvaqen for sale", true], ["Zuvaqen.com - For sale by owner", true], ["Zuvaqen - Lease this domain", true], ["Zuvaqen.com - Buy Now", true], ["Zuvaqen.com te koop", true], ["Zuvaqen.com - Price", false], ["“Zuvaqen.com” has been listed for sale", true], ["zuvaqen.com satılık", true], ["Zuvaqen.com - Buy & Sell", false], ["Zuvaqen - Koop en verkoop", false], ["zuvaqen.com | Atom", false], ["Get Zuvaqen.com", false], ["Zuvaqen is available", false], ["Zuvaqen - Expired", false]] as const) {
    for (const own of ["zuvaqen.com", "zuvaqen.io"]) for (const state of ["free", "held", "unknown", "nothing"] as const) {
      await threeWays({ results: [{ title, url: `https://${own}/` }], state }, (answer, how) => {
        const said = `${title}, ${own}, ${state}, ${how}`;
        const { verdict } = answer;
        fits(answer, own, said);
        assert.match(whoOf(answer), isOffer ? /^We name no holder/ : /^Not clear yet/, said);
        if (isOffer) return assert.ok(verdict.offered && texts(answer).some((t) => t.startsWith(`${own} opens a page that offers the domain`)), said);
        assert.ok(texts(answer).includes(`${own} opens a page titled “${title}”, and ${OPEN}`), said);
        assert.match(verdict.line, new RegExp(`a page was found on ${own.replace(".", "\\.")}, but ${OPEN}\\.$`, "i"), said);
        assert.doesNotMatch(JSON.stringify(verdict), NONE, said);
      });
    }
    // Only we have opened it. A title in doubt has the name, so the headline does not deny it.
    await threeWays({ state: "held", com: loaded(title) }, (answer, how) => {
      const said = `${title}, opened, ${how}`;
      fits(answer, "zuvaqen.com", said);
      if (isOffer) return assert.match(answer.followUps.com!.said, /looks like an offer (?:to sell|of) the domain/, said);
      assert.equal(answer.followUps.com!.said, `zuvaqen.com opens a page titled “${title}”. It was not confirmed that somebody uses the name.`, said);
      assert.equal(answer.verdict.line, `Look closer. zuvaqen.com cannot be registered, and a page was found on zuvaqen.com, but ${OPEN}.`, said);
      assert.match(whoOf(answer), /^Not clear yet/, said);
      assert.doesNotMatch(JSON.stringify(answer.verdict), NONE, said);
    });
  }
});

test("OA15 the usual title of a parked page is one, at the own address only and with the address in it", async () => {
  const title = "zuvaqen.com - zuvaqen Resources and Information.";
  for (const state of ["free", "held", "unknown", "nothing"] as const) await threeWays({ results: [{ title, url: COM }], state }, (answer, how) => {
    assert.ok(texts(answer).includes("zuvaqen.com opens a page that says that the domain is parked"), `${state}, ${how}`);
    assert.match(whoOf(answer), /^We name no holder/, `${state}, ${how}`);
    assert.notEqual(at(answer)?.state, "free", `${state}, ${how}`);
    assert.doesNotMatch(JSON.stringify(answer.verdict), /(?<![\w.-])zuvaqen\.com(?: and [\w.]+)? (?:can be registered|has a website)/, `${state}, ${how}`);
  });
  await threeWays({ state: "held", com: loaded(title) }, (answer, how) => {
    assert.match(answer.followUps.com!.said, /looks like a parked page/, how);
    assert.ok(!("holder" in answer.followUps.com!), how);
  });
  for (const url of [`${COM}blog/1`, "https://library.example/zuvaqen"]) assert.equal(offerOf({ title, url: new URL(url) }, "Zuvaqen", ["zuvaqen"]), null, url);
});

test("OA16 a domain for lease or rent is told as one that is offered, and not as one for sale, in every place", async () => {
  const LEASED = ["Zuvaqen - Lease this domain", "Lease zuvaqen.com", "Zuvaqen.com for lease", "For rent: zuvaqen.com", "zuvaqen.com for rent by owner", "Zuvaqen.com - Lease now", "Zuvaqen.com - Lease to own from $49/month", "zuvaqen.com - en alquiler", "Zuvaqen.com te huur", "Zuvaqen - Diese Domain mieten"];
  const SOLD = ["For sale or lease: zuvaqen.com", "Buy or lease zuvaqen.com", "Zuvaqen.com - Buy Now", "Zuvaqen.com te koop", "zuvaqen.com 域名出售"];
  for (const title of [...LEASED, ...SOLD]) {
    const isLeased = LEASED.includes(title);
    for (const state of ["free", "held", "unknown", "nothing"] as const) await threeWays({ results: [{ title, url: COM }], state }, (answer, how) => {
      const said = `${title}, ${state}, ${how}`;
      assert.ok(texts(answer).includes(`zuvaqen.com opens a page that offers the domain${isLeased ? "" : " for sale"}`), said);
      if (state === "held") assert.match(answer.followUps.com!.said, isLeased ? /That looks like an offer of the domain, so it shows nobody who uses the name\.$/ : /That looks like an offer to sell the domain, /, said);
      if (isLeased) assert.doesNotMatch(JSON.stringify([answer.verdict, answer.followUps.com?.said.replace(title, "")]).replaceAll(title, ""), /for sale|to sell/, said);
      assert.ok(at(answer) === undefined || (at(answer)!.state !== "free" && at(answer)!.price === undefined), said);
    });
    await threeWays({ state: "held", com: loaded(title) }, (answer, how) => assert.match(answer.followUps.com!.said, isLeased ? /That looks like an offer of the domain, / : /That looks like an offer to sell the domain, /, `${title}, ${how}`));
  }
  assert.deepEqual(offerOf({ title: "Zuvaqen.com for lease", url: new URL("https://zuvaqen.io/") }, "Zuvaqen", ["zuvaqen"]), { own: "zuvaqen.io", named: "zuvaqen.com", toLet: true });
});

test("OA14 beside such words a real user of the name stays a holder", async () => {
  for (const title of ["Zuvaqen | Fine lamps", "Zuvaqen Park", "Zuvaqen - Parking garages", "Zuvaqen: car for sale listings", "Zuvaqen Premium", "Zuvaqen | Insurance brokers", "Zuvaqen - domain-driven design tools",
    "Zuvaqen - Homes for sale", "Zuvaqen: real estate for sale", "Zuvaqen Resources", "Zuvaqen - Lease a car", "Zuvaqen - Get the app", "Zuvaqen is available on iOS and Android", "Zuvaqen - Domain registration and hosting", "Welcome to zuvaqen.com",
    "Zuvaqen.com - Cars for sale", "Zuvaqen.com: homes for rent", "Zuvaqen: boats for lease", "Zuvaqen - Buy now, pay later", "Zuvaqen | Buy shoes online", "Zuvaqen.com - Make great offers to your customers", "Zuvaqen: sale now on",
    "Zuvaqen - Winter sale", "Zuvaqen", "Zuvaqen Login Systems"]) {
    await threeWays({ results: [{ title, url: COM }], state: "held" }, (answer, how) => {
      assert.equal(answer.verdict.line, "Look closer. zuvaqen.com cannot be registered and has a website.", `${title}, ${how}`);
      assert.match(whoOf(answer), /zuvaqen\.com/, `${title}, ${how}`);
    });
    await threeWays({ state: "held", com: loaded(title) }, (answer, how) => assert.match(whoOf(answer), /^zuvaqen\.com: the page there has this name in its title/, `${title}, ${how}`));
  }
  // A seller of domains is known by its own name.
  for (const [name, title] of [["Sedo", "Sedo | Domain marketplace"], ["Atom", "Atom: Premium domains"]] as const) assert.deepEqual([searched(title, name, `${name.toLowerCase()}.com`), opened(title, name, `${name.toLowerCase()}.com`)], [null, "title"], title);
});

test("OA12 what is read of a title at the .com changes nothing in the number of paid calls", async () => {
  // As it was before the wider reading: opened when the search's title says too little, and never when it says enough.
  for (const [title, paid] of [["Zuvaqen: lamps", 2], ["Zuvaqen | Login", 2], ["zuvaqen.com is for sale", 2], ["Zuvaqen - Make an offer", 2], ["Zuvaqen is for sale", 2], ["zuvaqen.com | 1020: Access denied", 2], ["Zuvaqen.com - Buy Now", 2], ["Zuvaqen.com - Price", 2], ["Zuvaqen Login", 2], ["Zuvaqen - Buy & Sell", 2], ["zuvaqen.com 域名出售", 2], ["zuvaqen.com | Atom", 2], ["Zuvaqen Client Portal Login", 2], ["Customer Login | Zuvaqen", 2], ["Zuvaqen – Unsupported region", 2], ["Sorry, Zuvaqen is not available in your region", 2], ["Password Protected Store – Zuvaqen", 2], ["Zuvaqen is not available in your country", 2], ["Zuvaqen | Error 403", 3], ["Access denied", 3], ["Log in", 3]] as const) {
    const w = await world({ results: [{ title, url: COM }], state: "held", com: loaded("Garden tools") });
    await w.check("name=Zuvaqen");
    assert.equal(w.paid().length, paid + 2, `${title}: with the two second sources`);
  }
});

test("OA17 a title from a search is cut to the 120 signs of one that we read ourselves, before it is read as an offer or a refusal", async () => {
  const lamps = `Zuvaqen: ${"fine lamps made by hand, ".repeat(6)}`;
  const input = { id: "web", name: parseName("Zuvaqen") } as const;
  const way = needOf("web").ways[0]!;
  const read = (title: string, url = COM) => webMentions.read({ results: [{ title, url }] }, input.name, way);
  for (const end of ["| zuvaqen.com is for sale", "| This domain is for sale", "| Access denied"]) {
    const title = `${lamps}${end}`;
    const [facts, com] = [read(title), readCom("zuvaqen.com", "Zuvaqen", { title, url: COM, status: 200 }, { service: "a", cached: false })];
    assert.ok(com.state === "answered" && com.from === "page" && com.says === "title" && com.title === facts.mentions[0]!.title, "both read the same");
    assert.deepEqual([[...com.title].length <= 120, facts.site?.title, facts.mentions[0]!.offer, facts.mentions[0]!.refused], [true, "zuvaqen.com", undefined, undefined], end);
    await threeWays({ results: [{ title, url: COM }], state: "held" }, (answer, how) => {
      assert.doesNotMatch(JSON.stringify(answer), /for sale|Access denied/, how);
      assert.equal(answer.verdict.line, "Look closer. zuvaqen.com cannot be registered and has a website.", how);
    });
  }
  // The name itself stands in what was cut off: the page writes it all the same, and what is shown stays cut.
  const { mentions: [late], nearNames } = read(LATE.title, LATE.url);
  assert.deepEqual([late?.url, late?.title.endsWith("…"), [...late!.title].length <= 120, nearNames], [LATE.url, true, true, 0]);
  assert.equal(read("zuvaqen.com  is\nfor sale").mentions[0]!.offer?.own, "zuvaqen.com", "a short one is read whole");
  for (const part of ["a ", "buy ", "- ", "zuvaqen.com - buy now ", "“Zuvaqen” ", "出售 ", "x"]) {
    const title = part.repeat(10_000 / part.length).slice(0, 10_000);
    for (const [who, reads] of [["web", () => read(title)], ["a new question", () => missingPage.read({ results: [{ title, url: COM }] }, input, way)], ["opened", () => readCom("zuvaqen.com", "Zuvaqen", { title, url: COM, status: 200 }, { service: "a", cached: false })],
      ["at another address", () => read(title, LATE.url)], ["on a website", () => placePages.read({ results: [{ title, url: LATE.url }] }, { name: input.name, place: "lamps.example" }, way)]] as const) {
      const from = performance.now();
      reads();
      const took = performance.now() - from;
      assert.ok(took < 50, `${who}, ${JSON.stringify(part)}: ${took.toFixed(0)} ms`);
    }
  }
});

test("OA18 a page that has the name only behind the 120 signs is one that writes the name: the full answer does not deny it", async () => {
  await threeWays({ results: [LATE] }, (answer, how) => {
    const { verdict } = answer;
    assert.equal(verdict.advice, "Look closer", how);
    assert.match(verdict.line, /^Look closer\. Only one small use was found: 1 website writes about the name, for example "Lamps by hand, .*…"\.$/, how);
    assert.doesNotMatch(JSON.stringify([verdict.line, verdict.reason, verdict.rest, verdict.reasons, verdict.lines, verdict.cells.web]), NONE, how);
    assert.doesNotMatch(JSON.stringify([verdict.line, verdict.reason, verdict.rest, verdict.reasons]), /no page|can be registered/i, how);
  });
  // The same on a website that the visitor chose, and when a search reads a page again of which the site's own service gave the name.
  const name = parseName("Zuvaqen");
  const placed = placePages.read({ results: [LATE] }, { name, place: "lamps.example" }, needOf("web").ways[0]!);
  assert.deepEqual([placed.page?.url, placed.page?.title.endsWith("…"), placed.exact], [LATE.url, true, false]);
  const bySearch = { needs: ["contents"] } as unknown as Parameters<typeof loadedPage.read>[2];
  assert.equal(loadedPage.read({ results: [LATE] }, { name, place: "lamps.example", url: LATE.url, named: true }, bySearch).works, true);
});

test("OA3 the wide reading is that of the first page at the own address only, and where the address led to says it too", () => {
  for (const title of ["Domain for sale", "Buy zuvaqen.com", "Zuvaqen - Make an offer", "This website is for sale!", "Zuvaqen - Premium domain broker service"]) {
    for (const url of ["https://news.example/zuvaqen", `${COM}blog/1`, "https://shop.zuvaqen.com/"]) assert.equal(offerOf({ title, url: new URL(url) }, "Zuvaqen", ["zuvaqen"]), null, `${title} ${url}`);
    for (const url of [COM, "http://ww25.zuvaqen.com/", `${COM}lander`]) assert.deepEqual(offerOf({ title, url: new URL(url) }, "Zuvaqen", ["zuvaqen"]), { own: "zuvaqen.com" }, `${title} ${url}`);
  }
  for (const title of ["zuvaqen.com", "Zuvaqen", "Home"]) assert.equal(opened(title, "Zuvaqen", "zuvaqen.com", "https://www.dan.com/buy-domain/zuvaqen.com"), "for sale", title);
  // At another ending of the name it is told which one is offered. That another one is parked does not say who is here.
  const io = new URL("https://zuvaqen.io/");
  for (const title of ["For sale: Zuvaqen.com", "Zuvaqen.com - Buy Now", "Zuvaqen.com - For sale by owner"]) assert.deepEqual(offerOf({ title, url: io }, "Zuvaqen", ["zuvaqen"]), { own: "zuvaqen.io", named: "zuvaqen.com" }, title);
  for (const title of ["zuvaqen.com - parked", "zuvaqen.com - Domain Brokers", "Zuvaqen.com - Price", "zuvaqen.com - zuvaqen Resources and Information"]) assert.deepEqual([offerOf({ title, url: io }, "Zuvaqen", ["zuvaqen"]), mayOffer({ title, url: io }, "Zuvaqen", ["zuvaqen"])], [null, true], title);
  assert.equal(mayOffer({ title: "zuvaqen.com: garden tools", url: io }, "Zuvaqen", ["zuvaqen"]), false);
  // Of a host that only sounds like a market, a title that says who is there is believed.
  assert.deepEqual(["zuvaqen.com", "Zuvaqen: lamps"].map((title) => opened(title, "Zuvaqen", "zuvaqen.com", "https://bestdomains.example/zuvaqen")), ["for sale", "title"]);
  assert.equal(opened("zuvaqen.com", "Zuvaqen", "zuvaqen.com", "https://lamps.example/"), "empty title", "not a market");
});

test("OA4 such a page is told as found and not confirmed, or as an offer, and never as who has the name: found by a search and opened by us", async () => {
  const AT_COM: [title: string, line: string, com: RegExp][] = [
    ["Aftermarket.com | Zuvaqen.com is for sale", "zuvaqen.com opens a page that offers the domain for sale", /looks like an offer to sell/], ["Zuvaqen is parked free, courtesy of GoDaddy.com", "zuvaqen.com opens a page that says that the domain is parked", /looks like a parked page/],
    ["Buy Zuvaqen", "zuvaqen.com opens a page titled “Buy Zuvaqen”, and it was not confirmed that somebody uses the name", /titled? “Buy Zuvaqen”\. It was not confirmed that somebody uses the name\.$/],
    ["Zuvaqen | Login", "A page was found on zuvaqen.com, but it was not confirmed, because the site asked us to sign in", /looks like a login page, so we did not see what is behind it/],
    ["Zuvaqen Login", "A page was found on zuvaqen.com, but it was not confirmed, because the site asked us to sign in", /looks like a login page, so we did not see what is behind it/],
    ["Password Protected Store – Zuvaqen", "A page was found on zuvaqen.com, but it was not confirmed, because the site asked us to sign in", /looks like a login page/],
    ["Zuvaqen is not available in your country", "A page was found on zuvaqen.com, but it was not confirmed, because the site refused to show us the page", /That is a refusal/],
    ["Zuvaqen | 522: Connection timed out", "A page was found on zuvaqen.com, but it was not confirmed, because the site showed us an error", /did not work when we asked, so we did not see who is there/],
  ];
  for (const [title, says, comSays] of AT_COM) {
    const paid = await threeWays({ results: [{ title, url: COM }], state: "held", com: loaded(title) }, ({ verdict, followUps }, how) => {
      assert.ok(verdict.reasons.some((r) => r.text === says), `${title}, ${how}: ${verdict.reasons.map((r) => r.text)}`);
      assert.match(followUps.com!.said, comSays, `${title}, ${how}`);
      assert.doesNotMatch(JSON.stringify(verdict), /has a website|website zuvaqen\.com has/, `${title}, ${how}`);
    });
    const plain = await threeWays({ results: [{ title: "Zuvaqen: lamps", url: COM }], state: "held" }, ({ verdict }, how) => assert.match(verdict.line, /zuvaqen\.com cannot be registered and has a website/, how));
    assert.ok(paid <= plain + 1, `${title}: the page is opened once at most`);
    // Only we have opened it.
    await threeWays({ state: "held", com: loaded(title) }, (answer, how) => {
      assert.match(answer.followUps.com!.said, comSays, `${title}, ${how}`);
      assert.ok(!("holder" in answer.followUps.com!), `${title}, ${how}`);
      assert.doesNotMatch(whoOf(answer), /this name in its title/, `${title}, ${how}`);
    });
  }
  await threeWays({ state: "held", com: loaded("Zuvaqen Insurance Brokers") }, (answer, how) => assert.match(whoOf(answer), /zuvaqen\.com: the page there has this name in its title/, how));
});

test("OA5 an offer of the domain on a market's page is told of it, also when the address has the name and the ending apart", async () => {
  for (const [state, now] of [["free", "unsure"], ["held", "held"], ["unknown", "unknown"], ["nothing", undefined]] as const) {
    await threeWays({ results: [APART], state }, (answer, how) => {
      assert.ok(texts(answer).includes("A page on hugedomains.com says that the domain zuvaqen.com is for sale"), `${state}, ${how}`);
      assert.equal(at(answer)?.state, now, `${state}, ${how}`);
      assert.match(whoOf(answer), /We name no holder/, `${state}, ${how}`);
      if (state === "free") assert.deepEqual([answer.verdict.cells.domains.text, at(answer)!.offered], ["zuvaqen.com is offered for sale", "offered for sale"], how);
    });
  }
  for (const [end, page] of [["?domain=zuvaqen&tld=io", "Zuvaqen.io is for sale"], ["/zuvaqen/io", "Zuvaqen.io for sale"], ["/zuvaqen-io", "Zuvaqen.io is for sale"]]) assert.deepEqual(offerOf({ title: page!, url: new URL(`https://market.example/${end!.replace(/^\//, "")}`) }, "Zuvaqen", ["zuvaqen"]), { named: "zuvaqen.io" }, end);
  // Another ending says nothing of the .com, and news of a sale is no offer.
  await threeWays({ results: [{ title: "Zuvaqen.io is for sale | HugeDomains", url: "https://www.hugedomains.com/domain_profile.cfm?d=zuvaqen&e=io" }] }, (answer, how) => assert.deepEqual([at(answer)!.state, at(answer, "zuvaqen.io")!.state], ["free", "unsure"], how));
  await threeWays({ results: [{ title: "Zuvaqen.com is for sale", url: "https://news.example/2026/zuvaqen" }] }, (answer, how) => assert.deepEqual([at(answer)!.state, answer.verdict.offered], ["free", undefined], how));
  // A longer name that is offered is not listed as one that can be registered.
  await threeWays({ results: [{ title: "GetZuvaqen.com is for sale | HugeDomains", url: "https://www.hugedomains.com/domain_profile.cfm?d=getzuvaqen&e=com" }], state: "held" }, ({ followUps: { variants } }, how) => assert.ok(variants?.state === "answered" && variants.free.length > 0 && !variants.free.some((d) => d.domain === "getzuvaqen.com"), how));
});

test("OA6 an offer that does not say of which ending is told as that: not certain, and no price", async () => {
  await threeWays({ results: [UNNAMED] }, (answer, how) => {
    assert.deepEqual([at(answer)!.state, at(answer)!.offered, answer.verdict.cells.domains.text], ["unsure", WHICH, WHICH], how);
    assert.ok(texts(answer).includes("A page on sedo.com says that a domain of this name is for sale"), how);
    assert.equal(at(answer, "zuvaqen.dev")!.state, "free", how);
  });
});

test("OA7 an offer that only the question for a check without an answer has found, or the one about the kind, counts the same", async () => {
  for (const [down, asks] of [[/gleif/, /registered company/], [/companyenrich|thecompanies|crustdata|people/, /official website/]] as const) {
    const more = (results: object[]) => (s: Sent) => (down.test(s.route_id) ? reply(500, null) : asks.test(s.body?.query ?? "") ? reply(200, { results }) : undefined);
    const paid: number[] = [];
    for (const results of [[{ title: "Zuvaqen", url: "https://notes.example/zuvaqen" }, APART], [APART]]) {
      paid.push(await threeWays({ more: more(results) }, (answer, how) => {
        assert.deepEqual([at(answer)!.state, at(answer)!.offered, answer.verdict.cells.domains.text], ["unsure", "offered for sale", "zuvaqen.com is offered for sale"], `${asks} ${how}`);
        assert.ok(texts(answer).includes("A page on hugedomains.com says that the domain zuvaqen.com is for sale"), `${asks} ${how}`);
      }));
    }
    paid.push(await threeWays({ more: more([]) }, (answer, how) => assert.equal(at(answer)!.state, "free", `${asks} ${how}`)));
    assert.equal(new Set(paid).size, 1, "no paid call more");
  }
  await threeWays({ query: "&kind=board%20game", more: (s) => (isKind(s) ? reply(200, { results: [APART] }) : undefined) }, (answer, how) => {
    assert.deepEqual([at(answer)!.state, at(answer)!.offered], ["unsure", "offered for sale"], how);
    assert.notEqual(answer.verdict.advice, "Take it", how);
  });
});

test("OA8 where a site was seen the card speaks of the site, also when the registrar says nothing and an offer stands elsewhere", async () => {
  for (const offer of [UNNAMED, APART]) for (const state of ["held", "unknown", "nothing", "free"] as const) {
    await threeWays({ results: [SHOP, offer], state }, (answer, how) => {
      const { verdict } = answer;
      const said = `${offer.url}, ${state}, ${how}`;
      assert.equal(verdict.offered?.["zuvaqen.com"], undefined, said);
      if (state === "free") assert.equal(verdict.cells.domains.text, `zuvaqen.com is ${UNSURE}`, said);
      else assert.match(verdict.cells.domains.text, /^zuvaqen\.com (?:cannot be registered and )?has a website/, said);
      if (state !== "free") assert.ok(verdict.taken.includes("zuvaqen.com"), said);
    });
  }
  // With no site there the offer is told.
  await threeWays({ results: [UNNAMED], state: "unknown" }, ({ verdict }, how) => assert.deepEqual([verdict.offered, verdict.taken], [{ "zuvaqen.com": WHICH }, []], how));
});

test("OA9 a page to sign in at a part of the site was found: the headline does not deny it", async () => {
  for (const [title, state] of [["Zuvaqen - Sign in", "free"], ["Sign in", "free"], ["Zuvaqen - Sign in", "held"]] as const) {
    await threeWays({ results: [{ title, url: "https://app.zuvaqen.com/" }], state }, ({ verdict }, how) => {
      assert.doesNotMatch([verdict.line, verdict.rest, verdict.reason].join("\n"), NONE, `${title}, ${how}`);
      assert.match(verdict.line, /a page was found on app\.zuvaqen\.com, but it was not confirmed/i, `${title}, ${how}`);
      assert.equal(verdict.advice, "Look closer", how);
    });
  }
  await threeWays({ results: [{ title: "Zuvaqen: lamps", url: "https://app.zuvaqen.com/" }] }, (answer, how) => {
    assert.doesNotMatch(answer.verdict.line, NONE, how);
    assert.match(whoOf(answer), /app\.zuvaqen\.com/, how);
  });
  // Beside the site itself it adds nothing, and a page there of somebody else has not the name.
  await threeWays({ results: [{ title: "Zuvaqen - Sign in", url: "https://app.zuvaqen.com/" }, SHOP] }, ({ verdict }, how) => assert.equal(verdict.line, "Look closer. The website zuvaqen.com has this name.", how));
  await threeWays({ results: [{ title: "Mirabel", url: "https://shop.zuvaqen.com/" }] }, ({ verdict }, how) => assert.match(verdict.line, NONE, how));
});

test("OA10 a page at the address with the hyphen of the name was seen at the name's own address", async () => {
  for (const [title, url, line] of [["Garden tools", "https://zuva-qen.com/", /The website zuva-qen\.com has this name/], ["zuva-qen.com is for sale", "https://zuva-qen.com/", /zuva-qen\.com opens a page that offers the domain for sale/],
    ["Access denied", "https://www.zuva-qen.com/", /A page was found on zuva-qen\.com, but it was not confirmed/], ["Mirabel", "https://shop.zuva-qen.com/", /./]] as const) {
    for (const name of ["Zuva-Qen", "Zuvaqen"]) await threeWays({ name, results: [{ title, url }] }, (answer, how) => {
      assert.match(answer.verdict.line, line, `${name}, ${title}, ${how}`);
      assert.equal(answer.verdict.advice, "Look closer", `${name}, ${title}, ${how}`);
      if (title === "Mirabel") assert.ok(texts(answer).includes("A page was seen on shop.zuva-qen.com, an address of this name"), how);
    });
  }
  for (const results of [[], [{ title: "Garden tools", url: "https://zuva-qens.com/" }]]) await threeWays({ name: "Zuva-Qen", results }, ({ verdict }, how) => assert.equal(verdict.advice, "Take it", how));
});

test("OA11 on the page the card says it too, with no price", { skip: chromium ? false : "no Chromium is installed here" }, async () => {
  const page = await browser();
  const shown = async (given: World, id: string) => {
    const w = await world(given);
    await page.open(`${w.base}/?name=Zuvaqen`, 375);
    for (let i = 0; i < 400 && !(await page.js(`document.getElementById("lines")?.getClientRects().length > 0 && location.origin === "${w.base}"`)); i++) await pause(25);
    return { row: await page.js(`document.querySelector('[data-check="domains"] ${id}')?.textContent`) as string, all: await page.js(`document.querySelector("main").innerText`) as string };
  };
  try {
    const first = ".domain-list li";
    const offered = await shown({ results: [APART] }, first);
    assert.equal(offered.row, "zuvaqen.com: offered for sale");
    assert.doesNotMatch(offered.all, /zuvaqen\.com:? can be registered/);
    assert.equal((await shown({ results: [SHOP, UNNAMED], state: "unknown" }, first)).row, "zuvaqen.com: could not check, has a website");
    assert.equal((await shown({ results: [SHOP, UNNAMED], state: "nothing" }, ".site-seen")).row, "zuvaqen.com has a website.");
    assert.doesNotMatch((await shown({ results: [{ title: "Zuvaqen - Sign in", url: "https://app.zuvaqen.com/" }] }, first)).all, NONE);
    assert.match((await shown({}, first)).row, /^zuvaqen\.com: can be registered/);
    // Opened by us after the advice: then no sentence of the page denies it.
    const doubt = "zuvaqen.com opens a page titled “Zuvaqen - Parked”. It was not confirmed that somebody uses the name.";
    await shown({ state: "held", com: loaded("Zuvaqen - Parked") }, first);
    for (let i = 0; i < 400 && !(await page.js(`document.querySelector("main").innerText.includes(${JSON.stringify(doubt)})`)); i++) await pause(25);
    const all = await page.js(`document.querySelector("main").innerText`) as string;
    assert.ok(all.includes(doubt));
    assert.doesNotMatch(all, NONE);
  } finally {
    await page.close();
  }
});
