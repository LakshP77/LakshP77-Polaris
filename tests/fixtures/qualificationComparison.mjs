// Synthetic examples. Each entry has its own provenance, even when IDs coincide.
export const candidate = (fields = {}) => ({
  name: 'Sample Candidate', education: '', graduationYear: 0,
  experiences: [], projects: [], interests: [], targetRoles: [], skills: [], ...fields,
});
export const entry = (title, skills, description = '', id = 1) => ({
  id, title, skills, description, organization: 'Sample Cooperative',
});
export const project = (name, skills, description = '', id = 1) => ({ id, name, skills, description });
export const skill = value => ({ kind: 'technicalSkill', value });
export const profileExamples = [
  {
    role: 'Product manager',
    profile: candidate({ experiences: [{ ...entry('Committee chair', ['Team leadership']), kind: 'leadership' }] }),
    required: [{ kind: 'experience', value: 'Product management' },
      { kind: 'interpersonalSkill', value: 'Team leadership' }],
    statuses: ['notDemonstrated', 'supported'],
  },
  {
    role: 'Software engineer',
    profile: candidate({ projects: [project('Book search', ['React', 'Python'])] }),
    required: [skill('TypeScript'), { kind: 'anyOf', items: [skill('Python'), skill('R')] }],
    statuses: ['notDemonstrated', 'supported'],
  },
  {
    role: 'Data analyst',
    profile: candidate({ skills: ['PostgreSQL', 'postgresql'], projects: [project('Forecasting', ['Tableau'])] }),
    required: [{ kind: 'allOf', items: [
      { kind: 'anyOf', items: [skill('SQL'), skill('R')] }, skill('Tableau'),
    ] }, { kind: 'experience', value: '3 years of SQL' }],
    statuses: ['supported', 'partial'],
  },
  {
    role: 'Financial analyst',
    profile: candidate({ education: 'BSc in Finance', experiences: [entry('Treasury intern', ['Excel'])] }),
    required: [{ kind: 'education', value: 'Finance' }, { kind: 'certification', value: 'CFA' }, skill('Excel')],
    statuses: ['supported', 'notDemonstrated', 'supported'],
  },
  {
    role: 'Research assistant',
    profile: candidate({ experiences: [entry('Research assistant', ['Survey design'], 'Conducted interviews with volunteers.')] }),
    required: [{ kind: 'experience', value: 'Survey design' }, { kind: 'experience', value: 'Interviews' }],
    statuses: ['supported', 'partial'],
  },
  {
    role: 'Infrastructure engineer',
    profile: candidate({ skills: ['Kubernetes'], certifications: ['CKA'] }),
    required: [skill('AWS'), { kind: 'certification', value: 'CKA' }],
    statuses: ['notDemonstrated', 'supported'],
  },
];

function phrase(value) {
  if (!value.items) return value.value;
  return '(' + value.items.map(phrase).join(value.kind === 'anyOf' ? ' or ' : ' and ') + ')';
}

// These represent explicit human decisions in a test, never production auto-confirmation.
export function reviewedJob(role, required, preferred = []) {
  let sourceText = role;
  const qualifications = [];
  for (const [priority, values] of Object.entries({ required, preferred })) {
    for (const value of values) {
      sourceText += '\n' + priority + ': ';
      const quote = phrase(value);
      qualifications.push({
        id: String(qualifications.length + 1), priority, value, classification: 'explicit',
        review: 'confirmed', confirmedBy: 'user', evidence: [{ quote, start: sourceText.length }],
      });
      sourceText += quote;
    }
  }
  return { schemaVersion: 1, sourceText, opportunity: {}, qualifications, role: {}, employer: {} };
}
