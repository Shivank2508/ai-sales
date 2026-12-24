/**
 * Maps common Hindi survey replies (Devanagari or romanised) to the English
 * keywords the survey handlers understand. Order matters: phrases come before
 * the single words they contain ("pata nahi" is "don't know", not "no").
 */
const WORD_START = "(?<![\\p{L}\\p{M}])";
const WORD_END = "(?![\\p{L}\\p{M}])";

const RULES: Array<[RegExp, string]> = (
    [
        ["पता नहीं|मालूम नहीं|pata nahi|maloom nahi", "don't know"],
        ["याद नहीं|yaad nahi", "don't remember"],
        ["बाद में|baad (?:me|mein|main)", "call later"],
        ["नहीं (?:लिया|खरीदा|ख़रीदा)|nahi (?:liya|kharida)", "did not buy"],
        ["(?:जी|ji) (?:नहीं|नही|nahi)|नहीं|नही|nahi|nahin", "no"],
        ["(?:जी|ji) (?:हाँ|हां|haan)|हाँ|हां|हा|जी|haan ?ji|haan|bilkul|बिल्कुल|बिलकुल", "yes"],
        ["नो", "no"],
        ["यस", "yes"],
        ["शायद|shayad", "maybe"],
        ["टाइड", "tide"],
        ["सर्फ|सर्फ़", "surf"],
        ["एरियल", "ariel"],
        ["घड़ी", "ghadi"],
        ["फेना", "fena"],
        ["रिन", "rin"],
        ["व्हील", "wheel"],
        ["जिलेट", "gillette"],
        ["गार्ड", "guard"],
        ["महंगा|महँगा", "expensive"],
    ] as Array<[string, string]>
).map(([pattern, english]) => [
    new RegExp(`${WORD_START}(?:${pattern.normalize("NFC")})${WORD_END}`, "giu"),
    english,
]);

export function normalizeHindiReply(reply: string): string {
    // Speech recognition often hears a lone "no" as "know"
    if (/^know[.!]?$/i.test(reply.trim())) return "no";

    return RULES.reduce(
        (text, [pattern, english]) => text.replace(pattern, english),
        reply.normalize("NFC")
    ).trim();
}
