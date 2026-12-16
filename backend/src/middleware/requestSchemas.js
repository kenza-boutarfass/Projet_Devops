const { validators: v } = require('./validateRequest');

const email = v.string({ min: 3, max: 255, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ });
const displayName = v.string({ min: 1, max: 150 });
const projectIdentifier = (value) => (
  typeof value === 'string' &&
  value.length <= 255 &&
  /^[a-z0-9][a-z0-9-]*$/i.test(value)
    ? null
    : 'must be a valid project UUID or slug'
);

const schemas = {
  register: {
    schema: {
      email,
      password: v.string({ min: 8, max: 72 }),
      fullName: displayName,
      name: displayName,
      role: v.enumValue(['STUDENT', 'PROFESSOR', 'PROFESSIONAL'], { caseInsensitive: true }),
    },
    required: ['email', 'password'],
  },
  login: {
    schema: {
      email,
      password: v.string({ min: 1, max: 72 }),
    },
    required: ['email', 'password'],
  },
  taskListQuery: {
    schema: {
      status: v.enumValue(['ALL', 'PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED']),
      priority: v.enumValue(['ALL', 'LOW', 'MEDIUM', 'HIGH']),
      due: v.dateOrDueFilter,
      search: v.string({ max: 200 }),
    },
  },
  taskParams: { schema: { id: v.uuid() } },
  createTask: {
    schema: {
      title: v.string({ min: 1, max: 200 }),
      description: v.string({ max: 2000 }),
      priority: v.enumValue(['LOW', 'MEDIUM', 'HIGH']),
      dueDate: (value) => (value === null ? null : v.isoDate(value)),
      checklist: v.checklist,
    },
    required: ['title'],
  },
  updateTask: {
    schema: {
      title: v.string({ min: 1, max: 200 }),
      description: v.string({ max: 2000 }),
      priority: v.enumValue(['LOW', 'MEDIUM', 'HIGH']),
      dueDate: (value) => (value === null ? null : v.isoDate(value)),
      status: v.enumValue(['PENDING', 'IN_PROGRESS', 'COMPLETED']),
      checklist: v.checklist,
    },
    requireAny: true,
  },
  optionalChecklist: {
    schema: { items: v.checklist },
    allowEmpty: true,
  },
  agentExecution: {
    schema: { request: v.string({ min: 4, max: 1000 }) },
    required: ['request'],
  },
  approval: {
    schema: { planHash: v.string({ pattern: /^[a-f0-9]{64}$/i }) },
    allowEmpty: true,
  },
  reject: { schema: {}, allowEmpty: true },
  createProject: {
    schema: {
      name: v.string({ min: 3, max: 255 }),
      description: v.string({ max: 2000 }),
      environment: v.string({ max: 50 }),
      datasetName: v.string({ max: 255 }),
    },
    required: ['name'],
  },
  updateProject: {
    schema: {
      name: v.string({ min: 3, max: 255 }),
      description: v.string({ max: 2000 }),
      environment: v.string({ min: 1, max: 50 }),
      datasetName: v.string({ min: 1, max: 255 }),
      status: v.string({ min: 1, max: 50 }),
      qualityScore: (value) => (
        Number.isInteger(value) && value >= 0 && value <= 100
          ? null
          : 'must be an integer between 0 and 100'
      ),
    },
    requireAny: true,
  },
  projectParams: { schema: { id: projectIdentifier } },
  projectIdParams: { schema: { projectId: projectIdentifier } },
  datasetParams: { schema: { projectId: projectIdentifier, datasetId: v.uuid() } },
  uploadDataset: {
    schema: {
      datasetName: v.string({ min: 1, max: 255 }),
      csvContent: v.string({ min: 1, max: 10 * 1024 * 1024 }),
    },
    allowEmpty: true,
  },
  sampleDataset: {
    schema: { sampleType: v.enumValue(['customers', 'orders']) },
    allowEmpty: true,
  },
  ruleListQuery: {
    schema: {
      status: v.enumValue(['PROPOSED', 'APPROVED', 'REJECTED'], { caseInsensitive: true }),
      datasetId: v.uuid(),
    },
  },
  discoverRules: { schema: { datasetId: v.uuid() }, allowEmpty: true },
  ruleParams: {
    schema: { projectId: projectIdentifier, ruleId: v.uuid() },
  },
  updateRule: {
    schema: {
      status: v.enumValue(['PROPOSED', 'APPROVED', 'REJECTED'], { caseInsensitive: true }),
      severity: v.enumValue(['ERROR', 'WARNING', 'INFO'], { caseInsensitive: true }),
      description: v.string({ min: 1, max: 2000 }),
    },
    required: ['status'],
  },
  generateContract: {
    schema: {
      datasetId: v.uuid(),
      version: v.string({ min: 1, max: 50, pattern: /^v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/ }),
    },
    allowEmpty: true,
  },
  runValidation: {
    schema: { contractId: v.uuid(), datasetId: v.uuid() },
    allowEmpty: true,
  },
  feedback: {
    schema: { feedback: v.string({ min: 1, max: 5000 }) },
    required: ['feedback'],
  },
  emailListQuery: {
    schema: {
      status: v.enumValue(['ALL', 'DRAFT', 'SENT', 'REJECTED', 'FAILED'], { caseInsensitive: true }),
    },
  },
  createEmailDraft: {
    schema: {
      recipientEmail: email,
      recipientName: v.string({ max: 150 }),
      prompt: v.string({ max: 1000 }),
      subject: v.string({ max: 200 }),
      body: v.string({ max: 6000 }),
      category: v.enumValue(
        [
          'PROFESSOR_INQUIRY',
          'TEAMMATE_FOLLOWUP',
          'CLASS_ANNOUNCEMENT',
          'PROJECT_FEEDBACK',
          'STATUS_UPDATE',
          'STAKEHOLDER_COMM',
          'GENERAL',
        ],
        { caseInsensitive: true }
      ),
    },
    requireAny: true,
  },
  updateEmailDraft: {
    schema: {
      recipientEmail: email,
      recipientName: v.string({ max: 150 }),
      subject: v.string({ min: 1, max: 200 }),
      body: v.string({ min: 1, max: 6000 }),
      category: v.enumValue(
        [
          'PROFESSOR_INQUIRY',
          'TEAMMATE_FOLLOWUP',
          'CLASS_ANNOUNCEMENT',
          'PROJECT_FEEDBACK',
          'STATUS_UPDATE',
          'STAKEHOLDER_COMM',
          'GENERAL',
        ],
        { caseInsensitive: true }
      ),
    },
    requireAny: true,
  },
  sendEmail: {
    schema: {
      approved: (value) => (typeof value === 'boolean' ? null : 'must be a boolean'),
    },
    required: ['approved'],
  },
};

module.exports = { schemas };
