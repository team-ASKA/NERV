/** Every API route, by area. */

import type { App, Services } from '../services.js';
import { accountRoutes } from './account.js';
import { cetBankRoutes } from './admin/cet.js';
import { contentRoutes } from './admin/content.js';
import { platformRoutes } from './admin/platform.js';
import { authRoutes } from './auth.js';
import { cetRoutes } from './cet.js';
import { driveRoutes } from './drives.js';
import { fieldRoutes } from './field.js';
import { interviewRoutes } from './interviews.js';
import { joinRoutes } from './join.js';
import { learnRoutes } from './learn.js';
import { practiceRoutes } from './practice.js';
import { prepRoutes } from './prep.js';
import { resourceAndCustomTestRoutes } from './resources.js';
import { batchRoutes } from './teach/batches.js';
import { teachCetRoutes } from './teach/cet.js';
import { curriculumRoutes } from './teach/curriculum.js';
import { overviewRoutes } from './teach/overview.js';
import { teachReportRoutes } from './teach/reports.js';
import { staffRoutes } from './teach/staff.js';
import { studentRoutes } from './teach/students.js';
import { teachCustomTestRoutes } from './teach/tests.js';
import { workRoutes } from './teach/work.js';
import { voiceRoutes } from '../voice/routes.js';

export function registerRoutes(app: App, s: Services): void {
  authRoutes(app, s);
  joinRoutes(app, s);
  accountRoutes(app, s);
  learnRoutes(app, s);
  practiceRoutes(app, s);
  interviewRoutes(app, s);
  cetRoutes(app, s);
  prepRoutes(app, s);
  driveRoutes(app, s);
  resourceAndCustomTestRoutes(app, s);
  fieldRoutes(app, s);
  voiceRoutes(app, s);
  overviewRoutes(app, s);
  teachCetRoutes(app, s);
  curriculumRoutes(app, s);
  teachCustomTestRoutes(app, s);
  studentRoutes(app, s);
  batchRoutes(app, s);
  staffRoutes(app, s);
  teachReportRoutes(app, s);
  workRoutes(app, s);
  contentRoutes(app, s);
  cetBankRoutes(app, s);
  platformRoutes(app, s);
}
