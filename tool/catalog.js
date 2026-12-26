// The brooms of the game: what to show in the list, and which game files belong to each.
//   item: the game's id for it   model, cap: the model and the blueprint that carries it   phys: a small file only this blueprint uses
//   looks: which pictures each material slot wears (slots not named here are helpers of the cloth and stay out)
const B = "/Game/RiggedObjects/Props/FlyingBroom/";
const C = "/Game/Pawn/Player/Broom/Blueprints/Brooms/";
const broom = (name, folder, model, cap, looks, more = {}) => ({
  name,
  model: `${B}${folder}/${model}`,
  cap: `${C}${cap}`,
  phys: `${B}${folder}/${more.phys ?? `${model}_Rider_Cloth_Physics`}`,
  looks: Object.fromEntries(Object.entries(looks).map(([slot, pictures]) => [slot, `${B}${folder}/Textures/${pictures}`])),
  glow: more.glow ?? 0,
});
const cap = (name) => `${name}/BP_FlyingBroomCapsule_${name}`;

module.exports = {
  BroomWildFire: broom("Wild Fire", "WildFireBroom", "SK_WildFireBroom", cap("WildFire"), { lambert1: "T_WildFire" }, { glow: 1.5 }),
  BroomSilverArrow: broom("Silver Arrow", "SilverArrowBroom", "SK_SilverArrowBroom", cap("SilverArrow"), { M_Broom: "T_SilverArrow_Broom" }),
  BroomMoonTrimmer: broom("Moon Trimmer", "MoonTrimmerBroom", "SK_MoonTrimmerBroom", cap("MoonTrimmer"), { M_Broom: "T_MoonTrimmer_broom" }),
  BroomNightDancer: broom("Night Dancer", "NightDancerBroom", "SK_NightDancerBroom", cap("NightDancer"), { M_NightDancer_Broom: "T_NightDancer_Broom", M_clothRender1: "T_NightDancer_Broom", M_clothRender2: "T_NightDancer_Broom" }),
  BroomSkyScythe: broom("Sky Scythe", "SkyScytheBroom", "SK_SkyScytheBroom", cap("SkyScythe"), { M_broom: "T_SkyScytheBroom", M_clothRender: "T_SkyScytheBroom" }, { phys: "SK_SkyScytheBroom_Physics" }),
  BroomEmberDash: broom("Ember Dash", "EmberDashBroom", "SK_EmberDashBroom", cap("EmberDash"), { lambert1: "T_EmberDash1" }, { glow: 1.5 }),
  BroomBrightSpark: broom("Bright Spark", "BrightSparkBroom", "SK_BrightSparkBroom", cap("BrightSpark"), { lambert1: "T_BrightSparkBroom" }),
  BroomAeromancer: broom("Aeromancer", "AeromancerBroom", "SK_AeromancerBroom", cap("Aeromancer"), { M_Aeromancer_Broom: "T_Aeromancer_Broom" }),
  BroomWindWisp: broom("Wind Wisp", "WindWispBroom", "SK_WindWispBroom", cap("WindWisp"), { lambert1: "T_WindWisp", M_Broom: "T_WindWisp" }, { phys: "SK_WindWispBroom_Eider_Cloth_Physics" }),
  BroomYewWeaver: broom("Yew Weaver", "YewWeaveBroom", "SK_YewWeaverBroom", cap("YewWeaver"), { M_broom: "T_Broom_YewWeave_02", M_clothRender: "T_Broom_YewWeave_02" }),
  BroomLicketySwift: broom("Lickety Swift", "LicketySwiftBroom", "SK_LicketySwiftBroom", cap("LicketySwift"), { M_LicketySwift_Broom: "T_LicketySwift_Broom", M_clothRender: "T_LicketySwift_Broom" }),
  BroomFamilyAntique: broom("Family Antique", "FamilyAntiqueBroom", "SK_FamilyAntiqueBroom", cap("FamilyAntique"), { M_FamilyAntique_Broom: "T_FamilyAntique_Broom", M_clothRender: "T_FamilyAntique_Broom" }),
  BroomDarkWizard1: broom("Lavender Borealis", "DarkWizardBroom", "SK_DarkWizardBroom_01", "DarkWizard/BP_FlyingBroomCapsule_DarkWizard1", { M_DarkWizard_Broom_Bristles: "T_DarkWizard_Broom_Bristles", M_DarkWizard_Broom: "T_DarkWizard_Broom" }),
  BroomDarkWizard2: broom("Dark Lightning", "DarkWizardBroom", "SK_DarkWizardBroom_02", "DarkWizard/BP_FlyingBroomCapsule_DarkWizard2", { M_DarkWizard_Broom_Bristles: "T_DarkWizard_Broom_02" }),
  BroomFlyingClass1: broom("School Broom, plain", "FlyingClassBroom", "SK_FlyingClassBroom_01", "FlyingClass/BP_FlyingBroomCapsule_FlyingClass1", { M_Broom: "T_FlightClassBroom_01" }),
  BroomFlyingClass2: broom("School Broom, sturdy", "FlyingClassBroom", "SK_FlyingClassBroom_02", "FlyingClass/BP_FlyingBroomCapsule_FlyingClass2", { M_FlightClass_Broom_02: "T_FlyingClass_Broom_02" }),
  BroomFlyingClass3: broom("School Broom, wrapped", "FlyingClassBroom", "SK_FlyingClassBroom_03", "FlyingClass/BP_FlyingBroomCapsule_FlyingClass3", { M_FlightClass_Broom_02: "T_FlyingClass_Broom_03", M_FlightClass_Broom_02_clothRender: "T_FlyingClass_Broom_03" }),
};
