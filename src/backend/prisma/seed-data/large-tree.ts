/**
 * Họ Hoàng – cây lớn 300 người, 7 đời, sinh tự động bằng bộ số ngẫu nhiên cố định (mỗi lần
 * chạy ra đúng cùng dữ liệu). Dùng để test hiệu năng sơ đồ, danh sách, tìm kiếm, phân trang.
 * Dữ liệu tuân thủ quy tắc gia phả mặc định: tuổi thọ dưới 100, bố mẹ 19–45 tuổi khi sinh con,
 * con sinh trước khi bố mẹ mất, anh chị em cách nhau ít nhất 2 năm, mỗi người tối đa một cuộc
 * hôn nhân với người còn sống (tái hôn sau khi vợ mất hoặc ly hôn).
 */
import { convertDeathDate } from "@family-tree/shared-types/person";
import type { PersonPrivacyField } from "@family-tree/shared-types/person";
import {
  addDays,
  createRng,
  mirrorProfileOf,
  portraitUrl,
  upsertGrant,
  upsertMembership,
  upsertParentLinks,
  upsertPerson,
  upsertSpouseLinks,
  upsertTree,
  type ParentLink,
  type PersonSpec,
  type Rng,
  type SeedEnv,
  type SpouseLink,
} from "./helpers.js";
import { U } from "./users.js";

export const HOANG = { id: "seed-tree-hoang-lon", key: "hoang" };
export const LARGE_TREE_TARGET = 300;
const RNG_SEED = 20_261_202;
/** Năm mất muộn nhất (seed không tạo ngày mất trong tương lai). */
const LAST_DEATH_YEAR = 2025;
const LAST_BIRTH_YEAR = 2024;

/** Chữ lót theo đời của con trai trong dòng họ (đời 1 đến 8). */
const GENERATION_MIDDLE = ["Văn", "Đình", "Hữu", "Văn", "Minh", "Quốc", "Gia", "Bảo"];
const MALE_GIVEN = ["An", "Bình", "Cường", "Dũng", "Đạt", "Giang", "Hải", "Hiếu", "Hòa", "Hùng", "Khang", "Khoa", "Lâm", "Long", "Lực", "Minh", "Nam", "Nghĩa", "Phong", "Phúc", "Quân", "Sơn", "Tài", "Thắng", "Thành", "Thiện", "Toàn", "Trung", "Tuấn", "Việt"];
const FEMALE_GIVEN = ["Anh", "Bích", "Chi", "Dung", "Duyên", "Giang", "Hà", "Hạnh", "Hằng", "Hoa", "Hồng", "Huệ", "Hương", "Lan", "Liên", "Linh", "Loan", "Mai", "My", "Nga", "Ngọc", "Nhung", "Oanh", "Phương", "Quỳnh", "Tâm", "Thảo", "Thu", "Trang", "Yến"];
const SURNAMES = ["Nguyễn", "Trần", "Lê", "Phạm", "Vũ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý", "Phan", "Trịnh", "Đinh", "Lương", "Mai", "Tạ", "Cao", "Kiều"];
const MALE_MIDDLE = ["Văn", "Đức", "Quang", "Minh", "Xuân", "Hữu", "Thanh"];
const FEMALE_MIDDLE = ["Thị", "Thị", "Thu", "Ngọc", "Minh", "Kim", "Thanh"];
const PLACES = [
  { name: "Làng Hành Thiện, Xuân Trường, Nam Định", lat: 20.2969, lng: 106.3394 },
  { name: "Hà Nội", lat: 21.0285, lng: 105.8542 },
  { name: "Hải Phòng", lat: 20.8449, lng: 106.6881 },
  { name: "Thái Bình", lat: 20.4463, lng: 106.3366 },
  { name: "Thanh Hóa", lat: 19.8067, lng: 105.7852 },
  { name: "Đà Nẵng", lat: 16.0544, lng: 108.2022 },
  { name: "TP. Hồ Chí Minh", lat: 10.7769, lng: 106.7009 },
  { name: "Cần Thơ", lat: 10.0452, lng: 105.7469 },
];
const HOMETOWN = PLACES[0]!.name;
const OLD_JOBS = ["Nông dân", "Thợ rèn", "Thầy lang", "Buôn bán", "Thợ mộc", "Dệt vải", "Thầy đồ"];
const MID_JOBS = ["Giáo viên", "Bộ đội", "Công nhân", "Kỹ sư", "Bác sĩ", "Nông dân", "Cán bộ", "Y tá"];
const NEW_JOBS = ["Kỹ sư phần mềm", "Kế toán", "Giáo viên", "Bác sĩ", "Kinh doanh", "Nhân viên ngân hàng", "Kiến trúc sư", "Luật sư"];
const TITLES = ["Trưởng chi", "Cựu chiến binh", "Nhà giáo ưu tú", "Thạc sĩ", "Tiến sĩ", "Liệt sĩ"];
const PRIVACY_CHOICES: PersonPrivacyField[][] = [
  [],
  ["phone", "address"],
  ["phone"],
  ["address", "notes"],
  ["phone", "address", "biography"],
];

type Draft = {
  spec: PersonSpec;
  generation: number;
  birthYear: number;
  /** Năm mất (dương lịch), null nếu còn sống. */
  deathYear: number | null;
  /** Con trong dòng họ (không phải dâu, rể). */
  lineage: boolean;
};

export type LargeTree = {
  people: PersonSpec[];
  parents: ParentLink[];
  spouses: SpouseLink[];
  generationOf: Map<string, number>;
};

const pad2 = (value: number) => String(value).padStart(2, "0");

function birthString(rng: Rng, year: number) {
  const roll = rng.next();
  if (roll < 0.4) return `${year}-${pad2(rng.int(1, 12))}-${pad2(rng.int(1, 28))}`;
  if (roll < 0.65) return `${year}-${pad2(rng.int(1, 12))}`;
  return String(year);
}

function deathSpec(rng: Rng, year: number): PersonSpec["death"] {
  const roll = rng.next();
  const month = rng.int(1, 12);
  const day = rng.int(1, 28);
  if (roll < 0.4) {
    // Âm lịch đủ ngày, đổi từ một ngày dương lịch nên luôn hợp lệ (có khi rơi vào tháng nhuận).
    const lunar = convertDeathDate(
      { calendar: "SOLAR", date: { year, month, day }, leap: false },
      "LUNAR",
    );
    // Ngày dương cuối năm có thể là năm âm trước: vẫn sau ngày sinh của con (con sinh trước năm mất).
    return {
      date: `${lunar.date.year}-${pad2(lunar.date.month!)}-${pad2(lunar.date.day!)}`,
      calendar: "LUNAR",
      leap: lunar.leap,
    };
  }
  if (roll < 0.6) return { date: `${year}-${pad2(month)}-${pad2(day)}`, calendar: "SOLAR" };
  // Âm lịch chỉ có năm: năm âm có thể kéo sang tháng 1–2 năm dương sau, nên lấy năm trước cho chắc.
  if (roll < 0.8) return { date: String(year - 1), calendar: "LUNAR" };
  if (roll < 0.9) return { date: `${year}-${pad2(month)}`, calendar: "SOLAR" };
  return {};
}

/** Sinh dữ liệu cây lớn (hàm thuần, không ghi DB). */
export function buildLargeTree(target = LARGE_TREE_TARGET): LargeTree {
  const rng = createRng(RNG_SEED);
  const drafts: Draft[] = [];
  const parents: ParentLink[] = [];
  const spouses: SpouseLink[] = [];
  let counter = 0;

  const makePerson = (input: {
    gender: "MALE" | "FEMALE";
    birthYear: number;
    generation: number;
    lineage: boolean;
    name: string;
  }): Draft => {
    counter += 1;
    const id = `seed-h-${String(counter).padStart(3, "0")}`;
    const { birthYear } = input;
    // Sinh trước 1926 thì chắc chắn đã mất (người còn sống không quá 100 tuổi).
    const deathChance = birthYear < 1926 ? 1 : birthYear < 1960 ? 0.5 : 0.04;
    let deathYear: number | null = null;
    if (rng.chance(deathChance)) {
      const lifespan = birthYear < 1926 ? rng.int(45, 95) : rng.int(20, 90);
      deathYear = Math.min(birthYear + lifespan, LAST_DEATH_YEAR);
      if (deathYear <= birthYear) deathYear = birthYear + 1;
    }
    const age = (deathYear ?? 2026) - birthYear;
    const level = rng.next();
    const full = level < 0.3;
    const minimal = level >= 0.8;
    const jobs = birthYear < 1930 ? OLD_JOBS : birthYear < 1970 ? MID_JOBS : NEW_JOBS;
    const place = rng.pick(PLACES);
    const living = deathYear === null;
    const spec: PersonSpec = { id, name: input.name, gender: input.gender, birth: birthString(rng, birthYear) };
    if (!minimal) {
      spec.hometown = input.lineage ? HOMETOWN : rng.pick(PLACES).name;
      if (age >= 18) spec.occupation = birthYear >= 2003 ? "Sinh viên" : rng.pick(jobs);
      if (rng.chance(0.5)) spec.birthPlace = place.name;
    }
    if (full) {
      spec.birthPlace = place.name;
      if (age >= 30 && rng.chance(0.3)) spec.title = rng.pick(TITLES.filter((t) => living ? t !== "Liệt sĩ" : true));
      spec.biography = `${input.name} sinh năm ${birthYear} tại ${place.name}.${spec.occupation ? ` Làm nghề ${spec.occupation.toLowerCase()}.` : ""}`;
      if (rng.chance(0.4)) spec.notes = "Thông tin do con cháu bổ sung khi số hóa gia phả.";
      if (living && age >= 18) {
        spec.phone = `09${rng.int(10_000_000, 99_999_999)}`;
        spec.address = `${rng.int(1, 200)} đường số ${rng.int(1, 30)}, ${place.name}`;
        spec.location = { latitude: place.lat + rng.int(-50, 50) / 1000, longitude: place.lng + rng.int(-50, 50) / 1000 };
      }
      if (rng.chance(0.35)) spec.avatarUrl = portraitUrl(input.gender === "MALE" ? "men" : "women", rng.int(0, 99));
      spec.privateFields = rng.pick(PRIVACY_CHOICES);
    } else if (!minimal) spec.privateFields = ["phone", "address"];
    if (deathYear !== null) {
      spec.death = deathSpec(rng, deathYear);
      if (spec.death && !minimal && rng.chance(0.5)) spec.death.burialPlace = `Nghĩa trang ${place.name}`;
    }
    const draft = { spec, generation: input.generation, birthYear, deathYear, lineage: input.lineage };
    drafts.push(draft);
    return draft;
  };

  const lineageName = (gender: "MALE" | "FEMALE", generation: number) =>
    gender === "MALE"
      ? `Hoàng ${GENERATION_MIDDLE[generation - 1] ?? "Văn"} ${rng.pick(MALE_GIVEN)}`
      : `Hoàng Thị ${rng.pick(FEMALE_GIVEN)}`;
  const outsiderName = (gender: "MALE" | "FEMALE") =>
    `${rng.pick(SURNAMES)} ${rng.pick(gender === "MALE" ? MALE_MIDDLE : FEMALE_MIDDLE)} ${rng.pick(gender === "MALE" ? MALE_GIVEN : FEMALE_GIVEN)}`;

  /** Năm cuối cùng một người còn sinh được con (trước năm mất, chưa quá tuổi). */
  const lastChildYear = (person: Draft, maxAge: number) =>
    Math.min(person.birthYear + maxAge, (person.deathYear ?? 9999) - 1, LAST_BIRTH_YEAR);

  /** Sinh con cho một cặp, trả về danh sách con. */
  const addChildren = (father: Draft, mother: Draft, from: number, generation: number) => {
    const last = Math.min(lastChildYear(father, 55), lastChildYear(mother, 42));
    let year = Math.max(from, father.birthYear + 20, mother.birthYear + 19);
    const wanted = rng.int(1, 5);
    const kids: Draft[] = [];
    const adoptive = rng.chance(0.04);
    for (let order = 1; order <= wanted && year <= last && drafts.length < target; order++) {
      const gender = rng.chance(0.5) ? "MALE" : "FEMALE";
      const child = makePerson({ gender, birthYear: year, generation, lineage: true, name: lineageName(gender, generation) });
      // Con nuôi: chỉ đứa cuối của một vài cặp.
      const kind = adoptive && order === wanted ? "ADOPTIVE" : "BIOLOGICAL";
      parents.push(
        { parent: father.spec.id, child: child.spec.id, order, kind },
        { parent: mother.spec.id, child: child.spec.id, order, kind },
      );
      kids.push(child);
      year += rng.int(2, 4);
    }
    return kids;
  };

  const founder = makePerson({ gender: "MALE", birthYear: 1820, generation: 1, lineage: true, name: "Hoàng Văn Thủy" });
  founder.spec.title = "Thủy tổ họ Hoàng làng Hành Thiện";
  founder.spec.biography = "Thủy tổ dòng họ, từ Thanh Hóa ra lập nghiệp ở làng Hành Thiện năm 1845.";
  const queue: Draft[] = [founder];
  while (queue.length && drafts.length < target) {
    const person = queue.shift()!;
    if (person.generation >= 8) continue;
    const adultAt = person.birthYear + 20;
    if (adultAt > LAST_BIRTH_YEAR - 1 || (person.deathYear !== null && person.deathYear < adultAt + 2)) continue;
    // Con gái: có chồng nhưng con cái thường không ghi trong gia phả họ nội.
    if (person.spec.gender === "FEMALE") {
      if (person.birthYear < 2000 && rng.chance(0.7)) {
        const husband = makePerson({ gender: "MALE", birthYear: person.birthYear + rng.int(0, 6), generation: person.generation, lineage: false, name: outsiderName("MALE") });
        spouses.push({ a: person.spec.id, b: husband.spec.id });
      }
      continue;
    }
    if (person.birthYear >= 2000 && !rng.chance(0.3)) continue;
    const wife = makePerson({ gender: "FEMALE", birthYear: person.birthYear + rng.int(0, 8), generation: person.generation, lineage: false, name: outsiderName("FEMALE") });
    const divorced = person.birthYear >= 1950 && rng.chance(0.08);
    spouses.push({ a: person.spec.id, b: wife.spec.id, order: 1, status: divorced ? "DIVORCED" : "MARRIED" });
    const kids = addChildren(person, wife, 0, person.generation + 1);
    queue.push(...kids);
    // Tái hôn: sau khi ly hôn, hoặc vợ mất sớm khi chồng còn trẻ.
    const endYear = divorced ? person.birthYear + rng.int(30, 40) : wife.deathYear;
    if (
      endYear !== null &&
      endYear - person.birthYear < 50 &&
      (person.deathYear === null || person.deathYear > endYear + 3) &&
      endYear < LAST_BIRTH_YEAR - 2 &&
      rng.chance(divorced ? 0.7 : 0.6)
    ) {
      const second = makePerson({ gender: "FEMALE", birthYear: person.birthYear + rng.int(5, 15), generation: person.generation, lineage: false, name: outsiderName("FEMALE") });
      spouses.push({ a: person.spec.id, b: second.spec.id, order: 2 });
      queue.push(...addChildren(person, second, endYear + 1, person.generation + 1));
    }
  }
  return {
    people: drafts.map((draft) => draft.spec),
    parents,
    spouses,
    generationOf: new Map(drafts.map((draft) => [draft.spec.id, draft.generation])),
  };
}

export async function seedLargeTree(env: SeedEnv) {
  const { prisma, now } = env;
  const tree = buildLargeTree();
  await upsertTree(prisma, {
    id: HOANG.id,
    name: "Họ Hoàng – Hành Thiện (cây lớn)",
    ownerId: U.hoangOwner,
    description: `Gia phả ${tree.people.length} người, ${Math.max(...tree.generationOf.values())} đời, sinh tự động để test hiệu năng sơ đồ và danh sách.`,
    originPlace: HOMETOWN,
    location: { latitude: 20.2969, longitude: 106.3394 },
    originStory: "Thủy tổ Hoàng Văn Thủy từ Thanh Hóa ra lập nghiệp ở làng Hành Thiện năm 1845.",
    createdAt: addDays(now, -400),
  });
  await upsertMembership(prisma, { treeId: HOANG.id, userId: U.hoangOwner, role: "OWNER" });
  for (const person of tree.people) await upsertPerson(prisma, HOANG.id, person);
  await upsertParentLinks(prisma, HOANG, tree.parents);
  await upsertSpouseLinks(prisma, HOANG, tree.spouses);

  // Thành viên liên kết một người còn sống ở đời 6 (quản lý nhánh của mình), và một khách
  // quản lý cả nhánh lớn của người con trưởng đời 3.
  const parentIds = new Set(tree.parents.map((link) => link.parent));
  const member = tree.people.find(
    (person) =>
      tree.generationOf.get(person.id) === 6 &&
      person.gender === "MALE" &&
      !person.death &&
      Number(person.birth?.slice(0, 4)) <= 2005,
  );
  const branch = tree.people.find(
    (person) => tree.generationOf.get(person.id) === 3 && parentIds.has(person.id),
  );
  if (member) {
    // Tên tài khoản trùng tên hồ sơ đã liên kết.
    await prisma.user.update({ where: { id: U.hoangMember1 }, data: { name: member.name } });
    await upsertMembership(prisma, { treeId: HOANG.id, userId: U.hoangMember1, role: "MEMBER", personId: member.id, joinedAt: addDays(now, -30) });
    await upsertGrant(prisma, { treeId: HOANG.id, userId: U.hoangMember1, personId: member.id, grantedById: U.hoangOwner });
    await mirrorProfileOf(prisma, U.hoangMember1, member.id);
  }
  if (branch) {
    await upsertMembership(prisma, { treeId: HOANG.id, userId: U.hoangMember2, role: "GUEST", joinedAt: addDays(now, -2) });
    await upsertGrant(prisma, { treeId: HOANG.id, userId: U.hoangMember2, personId: branch.id, grantedById: U.hoangOwner });
  }
  return { size: tree.people.length, memberPersonId: member?.id ?? null, branchPersonId: branch?.id ?? null };
}
