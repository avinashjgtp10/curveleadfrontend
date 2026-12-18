// The "Duplicate" pipeline stage (same name the server looks up). It is an exit stage like "Unqualified": hidden by
// default, left out of funnels, and no automation or messages run for it. It is NOT a lost stage, so moving a lead
// to it asks for no lost reason and can be done in bulk.
export const DUPLICATE_STAGE = 'Duplicate';
export const isDuplicateStage = (name) => String(name ?? '').trim().toLowerCase() === DUPLICATE_STAGE.toLowerCase();
// The workspace's Duplicate stage (as listed by the stages API), or undefined when it has not been set up.
export const findDuplicateStage = (stages = []) => stages.find((s) => isDuplicateStage(s?.name));
