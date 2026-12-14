import "dotenv/config";
import cors from "cors";
import express from "express";

import { todos } from "./routes/todos";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});
app.use("/todos", todos);

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => {
  console.log(`Listening on http://localhost:${port}`);
});
