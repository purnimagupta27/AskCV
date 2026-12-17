import { betterAuth, type Auth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import mongoose from "mongoose";

function requiredEnv(name: string) {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`${name} is required for authentication.`);
    return value;
}

// Name the adapter via its public factory so declarations never reference the pnpm store.
type ServerAuthOptions = {
    baseURL: string;
    secret: string;
    database: ReturnType<typeof mongodbAdapter>;
    trustedOrigins: string[];
    socialProviders: {
        google: { prompt: "select_account"; clientId: string; clientSecret: string };
    };
};

export function createAuth(clientOrigin: string, serverOrigin: string): Auth<ServerAuthOptions> {
    const db = mongoose.connection.db;
    if (!db) throw new Error("Connect to MongoDB before initializing authentication.");

    const secret = requiredEnv("BETTER_AUTH_SECRET");
    if (secret.length < 32) throw new Error("BETTER_AUTH_SECRET must have at least 32 characters.");

    return betterAuth<ServerAuthOptions>({
        baseURL: serverOrigin,
        secret,
        database: mongodbAdapter(db),
        trustedOrigins: [clientOrigin],
        socialProviders: {
            google: {
                prompt: "select_account",
                clientId: requiredEnv("GOOGLE_CLIENT_ID"),
                clientSecret: requiredEnv("GOOGLE_CLIENT_SECRET"),
            },
        },
    });
}
