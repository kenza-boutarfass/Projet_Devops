const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function string({ min = 0, max, pattern, nullable = false } = {}) {
  return (value) => {
    if (nullable && value === null) return null;
    if (typeof value !== 'string') return 'must be a string';
    if (value.trim().length < min) return `must contain at least ${min} characters`;
    if (max !== undefined && value.length > max) return `must not exceed ${max} characters`;
    if (pattern && !pattern.test(value)) return 'has an invalid format';
    return null;
  };
}

function enumValue(values, { caseInsensitive = false } = {}) {
  return (value) => {
    if (typeof value !== 'string') return 'must be a string';
    const candidate = caseInsensitive ? value.trim().toUpperCase() : value;
    const allowed = caseInsensitive ? values.map((item) => item.toUpperCase()) : values;
    return allowed.includes(candidate) ? null : `must be one of: ${values.join(', ')}`;
  };
}

function uuid({ nullable = false } = {}) {
  return (value) => {
    if (nullable && value === null) return null;
    return isUuid(value) ? null : 'must be a valid UUID';
  };
}

function isoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return 'must use YYYY-MM-DD format';
  }
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value
    ? 'must be a valid calendar date'
    : null;
}

function dateOrDueFilter(value) {
  if (typeof value !== 'string') return 'must be a string';
  if (['ALL', 'OVERDUE', 'TODAY', 'UPCOMING', 'NO_DUE_DATE'].includes(value)) return null;
  return isoDate(value);
}

function checklist(value) {
  if (!Array.isArray(value)) return 'must be an array';
  if (value.length > 100) return 'must not contain more than 100 items';
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return `item ${index + 1} must be an object`;
    }
    const unknown = Object.keys(item).find((key) => !['id', 'text', 'completed'].includes(key));
    if (unknown) return `item ${index + 1} contains unsupported field "${unknown}"`;
    if (item.id !== undefined && (typeof item.id !== 'string' || item.id.length > 100)) {
      return `item ${index + 1} id must be a string up to 100 characters`;
    }
    if (typeof item.text !== 'string' || !item.text.trim() || item.text.length > 300) {
      return `item ${index + 1} text must contain 1 to 300 characters`;
    }
    if (item.completed !== undefined && typeof item.completed !== 'boolean') {
      return `item ${index + 1} completed must be a boolean`;
    }
  }
  return null;
}

function object(value, schema, { required = [], requireAny = false, allowEmpty = false } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return 'must be a JSON object';
  }
  const keys = Object.keys(value);
  if (!allowEmpty && keys.length === 0) return 'must not be empty';
  const unknown = keys.find((key) => !Object.prototype.hasOwnProperty.call(schema, key));
  if (unknown) return `contains unsupported field "${unknown}"`;

  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) return `${key} is required`;
  }

  if (requireAny && keys.length === 0) return 'must contain at least one supported field';

  for (const [key, validate] of Object.entries(schema)) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
    const error = validate(value[key]);
    if (error) return `${key} ${error}`;
  }
  return null;
}

function validateRequest({ body, query, params } = {}) {
  return (req, res, next) => {
    const errors = [];
    if (params) {
      const error = object(req.params, params.schema, {
        required: Object.keys(params.schema),
        allowEmpty: true,
      });
      if (error) errors.push(`params ${error}`);
    }
    if (query) {
      const error = object(req.query, query.schema, { allowEmpty: true });
      if (error) errors.push(`query ${error}`);
    }
    if (body) {
      const requestBody = req.body === undefined && body.allowEmpty ? {} : req.body;
      const error = object(requestBody, body.schema, {
        required: body.required || [],
        requireAny: body.requireAny || false,
        allowEmpty: body.allowEmpty || false,
      });
      if (error) errors.push(`body ${error}`);
    }

    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Request validation failed',
        errors,
      });
    }
    return next();
  };
}

const validators = {
  string,
  enumValue,
  uuid,
  isoDate,
  checklist,
  dateOrDueFilter,
  isUuid,
};

module.exports = { validateRequest, validators };
