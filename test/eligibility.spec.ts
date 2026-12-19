import { checkEligibility, normalizeMatric, normalizePhone, NG_PHONE } from '../src/common/utils';

const rule = (requiredLevel: number, minimumCGPA: number) => ({ requiredLevel, minimumCGPA });

describe('eligibility rules (official poster scenarios)', () => {
  it('TEST 1: 200L / 2.80 applies for Vice President II (200L, 2.50) -> eligible', () =>
    expect(checkEligibility(200, 2.8, rule(200, 2.5)).eligible).toBe(true));
  it('TEST 2: 200L / 3.80 applies for President (300L, 3.50) -> rejected on level', () => {
    const r = checkEligibility(200, 3.8, rule(300, 3.5));
    expect(r.eligible).toBe(false);
    expect(r.levelOk).toBe(false);
    expect(r.message).toBe('Sorry, you are not eligible for this position. The minimum requirement is 300 Level and 3.50 CGPA.');
  });
  it('TEST 3: 300L / 3.20 applies for President -> rejected on CGPA', () => {
    const r = checkEligibility(300, 3.2, rule(300, 3.5));
    expect(r.eligible).toBe(false);
    expect(r.cgpaOk).toBe(false);
  });
  it('TEST 4: 300L / 3.70 applies for President -> eligible', () =>
    expect(checkEligibility(300, 3.7, rule(300, 3.5)).eligible).toBe(true));
  it('exact CGPA boundary is eligible, just below is not', () => {
    expect(checkEligibility(300, 3.5, rule(300, 3.5)).eligible).toBe(true);
    expect(checkEligibility(300, 3.4, rule(300, 3.5)).eligible).toBe(false);
  });
  it('treats required level as a minimum (200 accepts 300 and 400; 300 rejects 200)', () => {
    expect(checkEligibility(300, 3, rule(200, 2.5)).eligible).toBe(true);
    expect(checkEligibility(400, 3, rule(200, 2.5)).eligible).toBe(true);
    expect(checkEligibility(200, 5, rule(300, 2)).eligible).toBe(false);
  });
  it('100 level is never eligible', () => expect(checkEligibility(100, 5, rule(200, 2)).eligible).toBe(false));
  it('financial secretary example message', () =>
    expect(checkEligibility(300, 3.7, rule(300, 3)).message).toBe(
      'Congratulations! You meet the eligibility requirements for this position.'));
});

describe('normalisation', () => {
  it('normalises matric numbers so variants collide', () =>
    expect(normalizeMatric(' ab/20 /001 ')).toBe(normalizeMatric('AB/20/001')));
  it('normalises and validates Nigerian phone numbers', () => {
    expect(normalizePhone('+234 801 234 5678')).toBe('08012345678');
    expect(NG_PHONE.test(normalizePhone('2348012345678'))).toBe(true);
    expect(NG_PHONE.test('12345')).toBe(false);
  });
});
