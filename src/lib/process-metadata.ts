import type { ProcessRecord } from "@/types/process";
import { NRE_BY_NAME, NRE_SIGLAS } from "@/constants/nre";
import { stripAccents, toTitleCase } from "@/lib/text";

export interface DashboardRecord extends ProcessRecord {
  localLabel: string;
  nreSigla: string | null;
  technician: string | null;
}

const TECHNICIAN_HINTS = new Set(["tecnico", "tecnica", "responsavel", "utgi"]);
const TECHNICIAN_STOP_WORDS = new Set([
  "arquivo",
  "arquivos",
  "atrasados",
  "base",
  "csv",
  "dados",
  "eprotocolo",
  "exportacao",
  "exportacoes",
  "painel",
  "processo",
  "processos",
  "protocolo",
  "protocolos",
  "relatorio",
  "relatorios",
  "seed",
  "tramite",
  "tramites",
  "tramitacao",
  "utgi",
]);

export function formatLocal(local: string | undefined | null): string {
  if (!local || local === "null" || !local.trim()) return "UTGI";

  let cleaned = local.trim();
  cleaned = cleaned.replace(/^SEED\/DG\/UTGI\//i, "").trim();
  cleaned = cleaned.replace(/^SEED\//i, "").trim();

  const uppercase = cleaned.toUpperCase();
  if (NRE_SIGLAS.has(uppercase)) return uppercase;

  if (uppercase.startsWith("DPGE")) {
    const parts = cleaned.split("/");
    return parts.length > 1 ? parts.slice(0, 2).join("/") : cleaned;
  }

  return cleaned || "UTGI";
}

export function getNreSigla(local: string | undefined | null): string | null {
  const formatted = formatLocal(local);
  const uppercase = formatted.toUpperCase();

  if (NRE_SIGLAS.has(uppercase)) return uppercase;

  const nreMatch = formatted.match(/N[UÚ]CLEO\s+REGIONAL\s+DE\s+EDUCA[CÇ][AÃ]O\s+(?:DE\s+)?(.+)/i);
  if (nreMatch?.[1]) {
    return NRE_BY_NAME.get(stripAccents(nreMatch[1]).toUpperCase()) ?? null;
  }

  return NRE_BY_NAME.get(stripAccents(formatted).toUpperCase()) ?? null;
}

export function formatInteressado(name: string | undefined | null): string {
  if (!name || name === "null" || !name.trim()) return "—";
  const text = name.trim();

  const nreMatch = text.match(/N[UÚ]CLEO\s+REGIONAL\s+DE\s+EDUCA[CÇ][AÃ]O\s+(?:DE\s+)?(.+)/i);
  if (nreMatch?.[1]) {
    const sigla = NRE_BY_NAME.get(stripAccents(nreMatch[1]).toUpperCase());
    return sigla ? `NRE ${sigla}` : `NRE ${toTitleCase(nreMatch[1].trim())}`;
  }

  if (text.length <= 40) return toTitleCase(text);

  const words = text.split(/\s+/);
  const skippedWords = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "A", "O", "EM", "NO", "NA"]);
  let built = "";
  let initials = "";
  let abbreviating = false;

  for (const word of words) {
    if (!abbreviating && built.length + word.length < 35) {
      built += `${built ? " " : ""}${toTitleCase(word.toLowerCase())}`;
      continue;
    }

    abbreviating = true;
    if (!skippedWords.has(word.toUpperCase()) && word.length > 1) {
      initials += word[0].toUpperCase();
    }
  }

  return initials ? `${built} - ${initials}` : built;
}

function cleanToken(token: string): string {
  const cleaned = token.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ]+$/g, "");
  return cleaned ? toTitleCase(cleaned) : "";
}

export function extractTechnicianFirstName(sourceFile: string | undefined | null): string | null {
  if (!sourceFile) return null;

  const basename = sourceFile.replace(/\.[^.]+$/, "");
  const tokens = basename.split(/[\s._-]+/).filter(Boolean);
  if (tokens.length === 0) return null;

  const normalizedTokens = tokens.map((token) => stripAccents(token).toLowerCase().replace(/[^a-z]/g, ""));

  for (let index = 0; index < normalizedTokens.length - 1; index += 1) {
    if (!TECHNICIAN_HINTS.has(normalizedTokens[index])) continue;

    const candidate = cleanToken(tokens[index + 1]);
    const normalizedCandidate = stripAccents(candidate).toLowerCase();
    if (candidate && !TECHNICIAN_STOP_WORDS.has(normalizedCandidate)) {
      return candidate;
    }
  }

  for (let index = 0; index < normalizedTokens.length; index += 1) {
    const normalized = normalizedTokens[index];
    if (!normalized || normalized.length < 3 || TECHNICIAN_STOP_WORDS.has(normalized)) continue;

    const candidate = cleanToken(tokens[index]);
    if (candidate) return candidate;
  }

  return null;
}

export function enrichProcessRecord(record: ProcessRecord): DashboardRecord {
  return {
    ...record,
    localLabel: formatLocal(record.localAtual),
    nreSigla: getNreSigla(record.localAtual),
    technician: extractTechnicianFirstName(record.sourceFile),
  };
}
