type PageRule = {
  path?: string;
  locales?: string[];
  match?: string;
  roles?: string[];
  permissions?: string[];
  deny?: boolean;
};

export type GroupRow = {
  id: number;
  name: string;
  permissions: unknown;
  page_rules: unknown;
};

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === 'string');
}

function parseJsonValue(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export function getGlobalPermissions(group: GroupRow) {
  return asStringArray(parseJsonValue(group.permissions));
}

function getPageRules(group: GroupRow): PageRule[] {
  const parsed = parseJsonValue(group.page_rules);

  if (!Array.isArray(parsed)) {
    return [];
  }

  return parsed.filter((rule): rule is PageRule => {
    return Boolean(rule && typeof rule === 'object');
  });
}

function getRulePermissions(rule: PageRule) {
  return new Set([...asStringArray(rule.roles), ...asStringArray(rule.permissions)]);
}

// Match the path rules in Wiki.js 2. A rule for "club/" only covers descendants.
function pageRuleMatches(rule: PageRule, path: string) {
  if (rule.locales?.length && !rule.locales.includes('en')) return false;
  const pattern = rule.path ?? '';
  switch (rule.match?.toUpperCase() ?? 'START') {
    case 'START':
      return path.startsWith(pattern);
    case 'EXACT':
      return path === pattern;
    case 'END':
      return path.endsWith(pattern);
    case 'REGEX':
      try {
        return new RegExp(pattern).test(path);
      } catch {
        return false;
      }
    default:
      return false;
  }
}

export function calculatePermissions(groups: GroupRow[], pagePath: string) {
  const global = new Set(groups.flatMap(getGlobalPermissions));
  const rules = groups
    .flatMap((group) =>
      getPageRules(group).map((rule) =>
        rule.roles === undefined && rule.permissions === undefined
          ? { ...rule, roles: [...getGlobalPermissions(group)] }
          : rule
      )
    )
    .filter((rule) => pageRuleMatches(rule, pagePath));
  const priorities = ['START', 'END', 'REGEX', 'EXACT'];
  function allowed(permission: string) {
    if (global.has('manage:system')) return true;
    if (!global.has(permission)) return false;
    let best = -1;
    let grant = false;
    for (const rule of rules) {
      if (!getRulePermissions(rule).has(permission)) continue;
      const score =
        (rule.path?.length ?? 0) * priorities.length +
        priorities.indexOf(rule.match?.toUpperCase() ?? 'START');
      if (score > best || (score === best && rule.deny)) {
        best = score;
        grant = !rule.deny;
      }
    }
    return grant;
  }
  const write = allowed('write:pages');
  return {
    canEdit: write,
    canCreate: write,
    canDelete: allowed('delete:pages'),
    canMove: allowed('manage:pages'),
  };
}

export function protectedAccess(groups: GroupRow[], path: string, allowed?: number[]) {
  const permissions = calculatePermissions(groups, path);
  if (!allowed || groups.some((g) => getGlobalPermissions(g).includes('manage:system')))
    return permissions;
  const canEdit =
    permissions.canEdit &&
    groups.some(
      (group) => allowed.includes(group.id) && calculatePermissions([group], path).canEdit
    );
  return { canEdit, canCreate: false, canMove: false, canDelete: false };
}
