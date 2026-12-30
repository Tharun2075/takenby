/**
 * Many code projects carry a product's name because they are made for it. Only the project's own
 * description decides that; without a clear word it is simply a code project with this name.
 */
import { sameName } from "./names.ts";

const KIND = "(?:clients?|wrappers?|librar(?:y|ies)|plug-?ins?|themes?|clones?|ports?|sdks?|bindings?|extensions?|add-?ons?|integrations?|connectors?|drivers?|modules?|packages?|apis?|bots?)";
/** After the name comes the end, or a word that shows that the name was meant: "for marrow segmentation" is about marrow. */
const ENDS = "(?=\\s*(?:$|[.,;:!?()\\[\\]/|–—-]|['’]s\\b)|\\s+(?:web|rest|http|graphql|public|apis?|apps?|sdk|services?|platform|website|server|player|desktop|in|with|written|using|and|or|that|which|on|for|from|by|to|based)\\b)";
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

export function madeFor(about: string | undefined, path: string, name: string): boolean {
  // Under an account with the name it is the holder's own work.
  if (!about || sameName(path.split("/")[0]!, name)) return false;
  const itself = `(?<![\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`;
  return [
    `\\b${KIND}\\s+(?:for|of|to|around)\\s+(?:(?:the|an?|your|official)\\s+)*${itself}${ENDS}`,
    `\\b(?:unofficial|third[- ]party)\\b[^.]{0,40}${itself}`,
    // "Name client" and "Name theme" may be what the project itself is called, so they say nothing.
    `${itself}(?:['’]s)?\\s+(?:clones?|wrappers?|sdks?|bindings?|(?:(?:web|rest|http|graphql)\\s+)?api\\s+(?:wrappers?|librar(?:y|ies)|bindings?|sdks?))\\b`,
  ].some((pattern) => new RegExp(pattern, "iu").test(about));
}
