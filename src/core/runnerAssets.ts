export const RUNNER_ASSETS = {
  humanRigGlb: '/models/human.glb',
  rockGlbs: [
    '/models/nature/Rock_1.glb',
    '/models/nature/Rock_3.glb',
    '/models/nature/Rock_Moss_1.glb',
  ] as readonly string[],
  /** Optional future glTF overrides for custom cyborg hero meshes */
  heroGlbOverrides: {} as Record<string, string | undefined>,
  /** Optional future glTF overrides for custom weapons */
  weaponGlbOverrides: {} as Record<string, string | undefined>,
};

