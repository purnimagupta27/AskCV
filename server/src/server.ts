import "dotenv/config";
import { createApp } from "./app.js";
import { createAuth } from "./config/auth.js";
import connectDB from "./config/db.js";
import { generateInterviewReport } from "./services/ai.service.js"
import {resume, jobDescription, selfDescription} from "./services/temp.js";

const PORT = Number(process.env.PORT ?? 3000);
const clientOrigin = new URL(process.env.CLIENT_ORIGIN ?? "http://localhost:5173").origin;
const serverOrigin = new URL(process.env.BETTER_AUTH_URL ?? `http://localhost:${PORT}`).origin;

await connectDB();
const auth = createAuth(clientOrigin, serverOrigin);
const app = createApp(auth, clientOrigin);


app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

await generateInterviewReport({ resume, selfDescription, jobDescription });

