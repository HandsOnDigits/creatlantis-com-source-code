export const PRIVATE_REFERENCES_FOLDER = {
  name: 'Private references',
  description: `
  A private library for storing and organizing images, journals, and other reference material.

  Keep content here for personal use, reuse it across your CreAtlantis content, or selectively share it through permanent public references and temporary links. Public references remain available until revoked, while temporary links expire automatically.

  Nothing becomes public simply by being stored here.`,
  visibility: 'PRIVATE' as const,
  systemType: 'PRIVATE_REFERENCES' as const,
}
