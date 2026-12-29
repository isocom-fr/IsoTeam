/**
 * Responsable des agents IA (MCP_ADMIN_EMAIL, dans apphosting.yaml et non dans l'application : aucun administrateur ne
 * peut le changer depuis IsoTeams). Variable vide, en développement : tout administrateur.
 */
export function isMcpOwner(email: string) {
  const owner = process.env.MCP_ADMIN_EMAIL?.trim().toLowerCase();
  return !owner || email.toLowerCase() === owner;
}
