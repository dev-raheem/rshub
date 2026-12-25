import {
  buildChecklist,
  docTypeStatus,
  isOwnKycKey,
  isProfileComplete,
  mandatoryDocTypes,
  missingForSubmission,
  notApprovedForApproval,
  pickSlug,
  type KycDocLike,
  type ProfileFields,
} from './kyc.js';

const profile: ProfileFields = {
  storeName: 'Sharma Electronics',
  legalName: 'Sharma Electronics Pvt Ltd',
  email: 'owner@sharma.in',
  phone: '+919876543210',
  panMasked: '••••••1234F',
  pickupLine1: '12 MG Road',
  pickupCity: 'Pune',
  pickupState: 'MH',
  pickupPincode: '411001',
  bankAccountHolder: 'Ravi Sharma',
  bankAccountMasked: '••••••••9012',
  bankIfsc: 'HDFC0001234',
  bankName: 'HDFC Bank',
};

describe('mandatoryDocTypes', () => {
  it('needs PAN + cancelled cheque, plus the GSTIN certificate only when a GSTIN is declared', () => {
    expect(mandatoryDocTypes(null)).toEqual(['PAN', 'CANCELLED_CHEQUE']);
    expect(mandatoryDocTypes('')).toEqual(['PAN', 'CANCELLED_CHEQUE']);
    expect(mandatoryDocTypes('27ABCDE1234F1Z5')).toEqual(['PAN', 'CANCELLED_CHEQUE', 'GSTIN_CERT']);
  });
});

describe('docTypeStatus', () => {
  it('prefers APPROVED > PENDING > REJECTED > MISSING', () => {
    const docs: KycDocLike[] = [
      { type: 'PAN', status: 'REJECTED' },
      { type: 'PAN', status: 'PENDING' },
      { type: 'CANCELLED_CHEQUE', status: 'REJECTED' },
      { type: 'GSTIN_CERT', status: 'PENDING' },
      { type: 'GSTIN_CERT', status: 'APPROVED' },
    ];
    expect(docTypeStatus(docs, 'PAN')).toBe('PENDING');
    expect(docTypeStatus(docs, 'CANCELLED_CHEQUE')).toBe('REJECTED');
    expect(docTypeStatus(docs, 'GSTIN_CERT')).toBe('APPROVED');
    expect(docTypeStatus(docs, 'ADDRESS_PROOF')).toBe('MISSING');
  });
});

describe('submission / approval gates', () => {
  it('blocks submission while a mandatory type is missing or only rejected', () => {
    expect(missingForSubmission([], null)).toEqual(['PAN', 'CANCELLED_CHEQUE']);
    expect(
      missingForSubmission(
        [
          { type: 'PAN', status: 'PENDING' },
          { type: 'CANCELLED_CHEQUE', status: 'REJECTED' },
        ],
        '27ABCDE1234F1Z5',
      ),
    ).toEqual(['CANCELLED_CHEQUE', 'GSTIN_CERT']);
    expect(
      missingForSubmission(
        [
          { type: 'PAN', status: 'PENDING' },
          { type: 'CANCELLED_CHEQUE', status: 'APPROVED' },
        ],
        null,
      ),
    ).toEqual([]);
  });

  it('blocks approval until every mandatory type has an APPROVED document', () => {
    const docs: KycDocLike[] = [
      { type: 'PAN', status: 'APPROVED' },
      { type: 'CANCELLED_CHEQUE', status: 'PENDING' },
      { type: 'OTHER', status: 'REJECTED' },
    ];
    expect(notApprovedForApproval(docs, null)).toEqual(['CANCELLED_CHEQUE']);
    expect(notApprovedForApproval([...docs, { type: 'CANCELLED_CHEQUE', status: 'APPROVED' }], null)).toEqual([]);
    expect(notApprovedForApproval([...docs, { type: 'CANCELLED_CHEQUE', status: 'APPROVED' }], '27ABCDE1234F1Z5')).toEqual(['GSTIN_CERT']);
  });
});

describe('isProfileComplete', () => {
  it('requires every field to be non-blank', () => {
    expect(isProfileComplete(profile)).toBe(true);
    expect(isProfileComplete({ ...profile, bankIfsc: '  ' })).toBe(false);
  });
});

describe('buildChecklist', () => {
  it('DRAFT seller with documents uploaded can submit; GSTIN item only when gstin is set', () => {
    const docs: KycDocLike[] = [
      { type: 'PAN', status: 'PENDING' },
      { type: 'CANCELLED_CHEQUE', status: 'PENDING' },
    ];
    const c = buildChecklist({ status: 'DRAFT', gstin: null, profile, docs, approvedAt: null });
    expect(c.items.map((i) => i.key)).toEqual(['PROFILE_COMPLETE', 'PAN_DOC', 'BANK_PROOF', 'SUBMITTED', 'APPROVED']);
    expect(c.items.find((i) => i.key === 'PAN_DOC')).toMatchObject({ done: true, documentStatus: 'PENDING' });
    expect(c.canSubmit).toBe(true);
    expect(c.missingDocuments).toEqual([]);

    const withGst = buildChecklist({ status: 'DRAFT', gstin: '27ABCDE1234F1Z5', profile, docs, approvedAt: null });
    expect(withGst.items.map((i) => i.key)).toContain('GSTIN_CERT');
    expect(withGst.canSubmit).toBe(false);
    expect(withGst.missingDocuments).toEqual(['GSTIN_CERT']);
  });

  it('marks submitted/approved by status and never allows re-submission while under review or approved', () => {
    const docs: KycDocLike[] = [
      { type: 'PAN', status: 'APPROVED' },
      { type: 'CANCELLED_CHEQUE', status: 'APPROVED' },
    ];
    const review = buildChecklist({ status: 'PENDING_REVIEW', gstin: null, profile, docs, approvedAt: null });
    expect(review.items.find((i) => i.key === 'SUBMITTED')!.done).toBe(true);
    expect(review.items.find((i) => i.key === 'APPROVED')!.done).toBe(false);
    expect(review.canSubmit).toBe(false);

    const approved = buildChecklist({ status: 'APPROVED', gstin: null, profile, docs, approvedAt: new Date() });
    expect(approved.items.every((i) => i.done)).toBe(true);
    expect(approved.canSubmit).toBe(false);

    const suspended = buildChecklist({ status: 'SUSPENDED', gstin: null, profile, docs, approvedAt: new Date() });
    expect(suspended.items.find((i) => i.key === 'APPROVED')!.done).toBe(true);

    const rejected = buildChecklist({ status: 'REJECTED', gstin: null, profile, docs, approvedAt: null });
    expect(rejected.items.find((i) => i.key === 'SUBMITTED')!.done).toBe(false);
    expect(rejected.canSubmit).toBe(true);
  });
});

describe('pickSlug', () => {
  it('returns the base when free and the first free numeric suffix otherwise', () => {
    expect(pickSlug('sharma-electronics', new Set())).toBe('sharma-electronics');
    expect(pickSlug('sharma-electronics', new Set(['sharma-electronics']))).toBe('sharma-electronics-2');
    expect(pickSlug('sharma-electronics', new Set(['sharma-electronics', 'sharma-electronics-2', 'sharma-electronics-3']))).toBe(
      'sharma-electronics-4',
    );
  });

  it('falls back to "store" for empty slugs and keeps results within 80 chars', () => {
    expect(pickSlug('', new Set())).toBe('store');
    const long = 'a'.repeat(100);
    const s = pickSlug(long, new Set([long.slice(0, 72)]));
    expect(s.length).toBeLessThanOrEqual(80);
    expect(s).toBe(`${'a'.repeat(72)}-2`);
  });
});

describe('isOwnKycKey', () => {
  it('only accepts keys under kyc/<sellerId>/ without traversal tricks', () => {
    expect(isOwnKycKey('kyc/sel1/abc.pdf', 'sel1')).toBe(true);
    expect(isOwnKycKey('kyc/sel2/abc.pdf', 'sel1')).toBe(false);
    expect(isOwnKycKey('kyc/sel1/', 'sel1')).toBe(false);
    expect(isOwnKycKey('kyc/sel1/../sel2/abc.pdf', 'sel1')).toBe(false);
    expect(isOwnKycKey('kyc/sel1//abc.pdf', 'sel1')).toBe(false);
    expect(isOwnKycKey('kyc/sel10/abc.pdf', 'sel1')).toBe(false);
    expect(isOwnKycKey('public/kyc/sel1/abc.pdf', 'sel1')).toBe(false);
    expect(isOwnKycKey('kyc/sel1/a b.pdf', 'sel1')).toBe(false);
  });
});
