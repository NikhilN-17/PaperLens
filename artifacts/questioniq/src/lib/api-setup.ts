import { setAuthTokenGetter } from "@workspace/api-client-react";
import { getToken } from "./auth";

// Initialize the API client to use our auth token
setAuthTokenGetter(getToken);
