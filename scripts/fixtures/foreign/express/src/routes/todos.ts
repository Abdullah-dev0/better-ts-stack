import { Router } from "express";

import { db } from "../db";

export const todos = Router();

todos.get("/", async (_req, res) => {
  res.json(await db.todo.findMany());
});
