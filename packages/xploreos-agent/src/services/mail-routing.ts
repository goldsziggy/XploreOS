export interface AddressableChild {
  id: string;
  displayName: string;
}

export interface MailRecipient {
  name?: string;
  address?: string;
}

export function childAddressKeys(child: AddressableChild): string[] {
  const name = child.displayName.trim().toLowerCase();
  const slug = name.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const keys = [child.id.trim().toLowerCase(), name, slug];
  return [...new Set(keys.filter((key) => key.length > 0))];
}

function localPart(address: string): string {
  return address.split('@')[0]?.trim().toLowerCase() ?? '';
}

function plusTag(local: string): string | null {
  const plus = local.lastIndexOf('+');
  if (plus < 0 || plus === local.length - 1) return null;
  return local.slice(plus + 1);
}

/**
 * Pick the child a postcard is addressed to.
 * A single explorer still receives mail addressed only to the family mailbox.
 * With more than one explorer, mail that names nobody waits for a parent.
 */
export function resolveInboundChild(
  children: AddressableChild[],
  hints: { recipients?: MailRecipient[]; headerChild?: string | null }
): { ok: true; profileId: string; how: 'named' | 'only-child' } | { ok: false; reason: string } {
  if (children.length === 0) {
    return { ok: false, reason: 'No explorer is set up to receive mail' };
  }

  const byKey = new Map<string, string>();
  for (const child of children) {
    for (const key of childAddressKeys(child)) {
      if (!byKey.has(key)) byKey.set(key, child.id);
    }
  }

  const tokens: string[] = [];
  const header = hints.headerChild?.trim().toLowerCase();
  if (header) tokens.push(header);
  for (const recipient of hints.recipients ?? []) {
    const name = recipient.name?.trim().toLowerCase();
    if (name) tokens.push(name);
    const address = recipient.address?.trim().toLowerCase();
    if (!address) continue;
    const local = localPart(address);
    if (local) tokens.push(local);
    const tag = plusTag(local);
    if (tag) tokens.push(tag);
  }

  const matched = new Set<string>();
  for (const token of tokens) {
    const id = byKey.get(token);
    if (id) matched.add(id);
  }

  if (matched.size === 1) {
    return { ok: true, profileId: [...matched][0]!, how: 'named' };
  }
  if (matched.size > 1) {
    return {
      ok: false,
      reason: 'This postcard names more than one explorer. A parent can choose who receives it.',
    };
  }
  if (children.length === 1) {
    return { ok: true, profileId: children[0]!.id, how: 'only-child' };
  }
  return {
    ok: false,
    reason: 'This postcard does not name an explorer. A parent can choose who receives it.',
  };
}
