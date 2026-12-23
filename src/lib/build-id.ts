// Which version of the portal is running. Railway sets these for every deploy. Without them (local use) it is a fixed value,
// so the "portal updated" notice never shows by mistake.
export const BUILD_ID = process.env.RAILWAY_GIT_COMMIT_SHA || process.env.RAILWAY_DEPLOYMENT_ID || "dev";
