const { readFileSync } = require("node:fs");
const { isAbsolute } = require("node:path");

const qaProjectId = "uokay-qa";
const qaPackageName = "com.uokay.app";

// Only an explicitly configured, local QA build gets FCM client settings.
// Never read or embed a server service-account credential.
module.exports = ({ config }) => {
  const file = process.env.UOKAY_QA_ANDROID_GOOGLE_SERVICES_FILE?.trim();
  if (!file) return config;
  if (!isAbsolute(file)) throw new Error("QA Firebase client config must use an absolute path.");
  let json;
  try {
    json = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error("QA Firebase client config is unavailable or invalid.");
  }
  const androidClient = Array.isArray(json.client) && json.client.find(
    (client) => client?.client_info?.android_client_info?.package_name === qaPackageName
  );
  if (
    json.project_info?.project_id !== qaProjectId ||
    config.android?.package !== qaPackageName ||
    typeof androidClient?.client_info?.mobilesdk_app_id !== "string" ||
    !androidClient.api_key?.some((key) => typeof key?.current_key === "string" && key.current_key.length > 0) ||
    "private_key" in json || "client_email" in json
  ) {
    throw new Error("QA Firebase client config does not match the approved project and Android package.");
  }
  return { ...config, android: { ...config.android, googleServicesFile: file } };
};
