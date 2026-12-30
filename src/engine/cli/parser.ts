export interface ParsedCliCommand {
  raw: string;
  program: string; // e.g., 'aws', 'help', 'clear'
  service: string; // e.g., 'ec2', 's3', 'iam'
  operation: string; // e.g., 'describe-instances', 'ls'
  positionals: string[];
  flags: Record<string, string | boolean | string[]>;
}

/**
 * Tokenizes a shell-like command string respecting single and double quotes.
 */
export function tokenize(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === '\\' && quote !== "'") {
      escaping = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

export function parseCliCommand(input: string): ParsedCliCommand | null {
  const raw = input.trim();
  if (!raw) return null;
  const tokens = tokenize(raw);
  if (tokens.length === 0) return null;

  const program = tokens[0].toLowerCase();
  const service = (tokens[1] ?? '').toLowerCase();
  const operation = (tokens[2] ?? '').toLowerCase();
  const positionals: string[] = [];
  const flags: Record<string, string | boolean | string[]> = {};

  let i = program === 'aws' ? 3 : 1;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.startsWith('--')) {
      const eqIdx = tok.indexOf('=');
      if (eqIdx !== -1) {
        const key = tok.slice(2, eqIdx);
        flags[key] = tok.slice(eqIdx + 1);
        i++;
      } else {
        const key = tok.slice(2);
        const vals: string[] = [];
        let j = i + 1;
        while (j < tokens.length && !tokens[j].startsWith('--')) {
          vals.push(tokens[j]);
          j++;
        }
        if (vals.length === 0) {
          flags[key] = true;
        } else if (vals.length === 1) {
          flags[key] = vals[0];
        } else {
          flags[key] = vals;
        }
        i = j;
      }
    } else {
      positionals.push(tok);
      i++;
    }
  }

  return { raw, program, service, operation, positionals, flags };
}
