import { Router, type IRouter } from "express";
import healthRouter from "./health";
import configRouter from "./config";
import authRouter from "./auth";
import documentsRouter from "./documents";
import questionsRouter from "./questions";
import analysisRouter from "./analysis";
import aiAnalysisRouter from "./aiAnalysis";
import dashboardRouter from "./dashboard";
import exportRouter from "./exportRoutes";
import analyticsRouter from "./analytics";

const router: IRouter = Router();

router.use(healthRouter);
router.use(configRouter);
router.use(authRouter);
router.use(documentsRouter);
router.use(questionsRouter);
router.use(analysisRouter);
router.use(aiAnalysisRouter);
router.use(dashboardRouter);
router.use(exportRouter);
router.use(analyticsRouter);

export default router;
