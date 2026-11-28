import {TokenCache} from "./tokenCache"
import { env } from "../_generated/server"


const cache = new TokenCache()

export interface TokenResponse {
    access_token: string;
    expires_in: number;
    token_type: string;
}

// iotec's token endpoint, from their API docs (OAuth 2.0 client credentials).
const DEFAULT_TOKEN_URL = "https://id.iotec.io/connect/token"

const fetchToken = async (): Promise<TokenResponse> => {
    const clientId = env.IOTEC_AUTH_CLIENT_ID
    const clientSecret = env.IOTEC_AUTH_CLIENT_SECRET
    if (!clientId || !clientSecret) {
        throw new Error("iotecPay credentials are not configured")
    }
    const params = new URLSearchParams();
    params.append('client_id', clientId);
    params.append('client_secret', clientSecret);
    params.append('grant_type', 'client_credentials');

    const tokenUrl = env.IOTEC_AUTH_TOKEN_URL ?? DEFAULT_TOKEN_URL
    const response = await fetch(tokenUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params,
    })

    if (!response.ok) {
        console.error('Failed to fetch iotec auth token:', response.status, response.statusText);
        throw new Error(`iotecPay authentication failed (HTTP ${response.status}).`);
    }

    return await response.json() as Promise<TokenResponse>
}

export const getToken = async (): Promise<string> => {
    const cachedToken = cache.get('iotec-token')

    if (cachedToken) {
        return cachedToken
    }

    const newToken = await fetchToken()
    cache.set('iotec-token', newToken.access_token, Math.max(0, newToken.expires_in - 60) * 1000)
    return newToken.access_token
}
