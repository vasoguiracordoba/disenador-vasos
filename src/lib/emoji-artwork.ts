export function emojiArtworkUrl(symbol:string) {
  const code=Array.from(symbol,char=>char.codePointAt(0)!.toString(16)).join("-");
  return "/emojis/"+code;
}
