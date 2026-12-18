"""Build a clean sample-semester RKStorage for Play Store screenshots.

Usage: python make_sample.py <base RKStorage (for flags)> <out RKStorage>
Keeps the base's onboarding/tour/theme flags, replaces the ledger and active term.
"""
import json, random, sqlite3, shutil, sys, time
from datetime import date, datetime, timedelta, timezone

random.seed(7)
PH = timezone(timedelta(hours=8))
TODAY = date(2026, 12, 17)  # Thursday
TERM_START, TERM_END = date(2026, 8, 24), date(2027, 1, 16)

def iso_local(d, h=23, m=59):
    return datetime(d.year, d.month, d.day, h, m, tzinfo=PH).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')

_n = 0
def gid(prefix):
    global _n
    _n += 1
    return f'{prefix}{_n:03d}x'

YEAR_ID, SEM_ID = 'yr2627demo', 'sem1demo'

subjects_spec = [
    # name, code, units, colorIdx, (midterm %, finals % so far)
    ('Calculus II', 'MATH 22', 3, 0, (93, 90)),
    ('General Chemistry', 'CHEM 16', 4, 1, (88, 91)),
    ('Intro to Programming', 'CMSC 12', 3, 2, (96, 94)),
    ('University Physics I', 'PHYS 71', 4, 3, (85, 87)),
    ('Purposive Communication', 'GE PCOM', 3, 4, (92, 95)),
    ('Fitness & Wellness', 'PE 2', 2, 5, (97, 98)),
]

def items(names, target, filled=True):
    out = []
    for n in names:
        mx = random.choice([20, 25, 30, 40, 50, 100])
        sc = '' if not filled else max(0, min(mx, round(mx * (target + random.uniform(-4, 4)) / 100)))
        out.append({'id': gid('it'), 'name': n, 'score': sc, 'max': mx, 'weight': '', 'subItems': []})
    return out

def periods(mid, fin):
    return [
        {'id': gid('pe'), 'name': 'Midterm', 'weight': 50, 'components': [
            {'id': gid('co'), 'name': 'Quizzes', 'weight': 25, 'items': items(['Quiz 1', 'Quiz 2', 'Quiz 3', 'Quiz 4'], mid)},
            {'id': gid('co'), 'name': 'Long Exams', 'weight': 40, 'items': items(['Long Exam 1', 'Long Exam 2'], mid)},
            {'id': gid('co'), 'name': 'Projects & Labs', 'weight': 35, 'items': items(['Project 1', 'Lab Work'], mid)},
        ]},
        {'id': gid('pe'), 'name': 'Finals', 'weight': 50, 'components': [
            {'id': gid('co'), 'name': 'Quizzes', 'weight': 25,
             'items': items(['Quiz 5', 'Quiz 6', 'Quiz 7'], fin) + items(['Quiz 8'], fin, filled=False)},
            {'id': gid('co'), 'name': 'Long Exams', 'weight': 40,
             'items': items(['Long Exam 3'], fin) + items(['Final Exam'], fin, filled=False)},
            {'id': gid('co'), 'name': 'Projects & Labs', 'weight': 35,
             'items': items(['Project 2'], fin) + items(['Final Project'], fin, filled=False)},
        ]},
    ]

subjects = []
by_code = {}
for name, code, units, color, (mid, fin) in subjects_spec:
    s = {'id': gid('sub'), 'name': name, 'code': code, 'units': units, 'colorIdx': color,
         'passingPercent': 60, 'gradeTrackingEnabled': True, 'hasSchedule': True,
         'periods': periods(mid, fin), 'requirements': []}
    subjects.append(s)
    by_code[code] = s

# day: 0 = Monday … 6 = Sunday; startHour float; duration hours
class_spec = [
    ('MATH 22', 0, 7.5, 1.5, 'MB 204'), ('MATH 22', 2, 7.5, 1.5, 'MB 204'),
    ('CHEM 16', 1, 9.0, 1.5, 'Chem Pav 1'), ('CHEM 16', 3, 9.0, 1.5, 'Chem Pav 1'), ('CHEM 16', 4, 13.0, 3.0, 'Chem Lab 3'),
    ('CMSC 12', 0, 10.0, 1.5, 'ICS LH 3'), ('CMSC 12', 2, 10.0, 1.5, 'ICS LH 3'), ('CMSC 12', 3, 13.0, 3.0, 'PC Lab 2'),
    ('PHYS 71', 1, 13.0, 1.5, 'NIP R2'), ('PHYS 71', 4, 10.0, 1.5, 'NIP R2'),
    ('GE PCOM', 1, 16.0, 1.5, 'AS 101'), ('GE PCOM', 3, 16.0, 1.5, 'AS 101'),
    ('PE 2', 5, 8.0, 2.0, 'Gym A'),
]
classes = []
for code, day, start, dur, room in class_spec:
    s = by_code[code]
    classes.append({'id': gid('cl'), 'name': code, 'day': day, 'startHour': start, 'duration': dur,
                    'room': room, 'subjectId': s['id'], 'colorIdx': s['colorIdx']})

# Attendance: every past session, mostly present.
log = {}
d = TERM_START
while d <= TODAY:
    wd = d.weekday()
    for c in classes:
        if c['day'] != wd:
            continue
        if d == TODAY and c['startHour'] + c['duration'] > 22.5:
            continue
        r = random.random()
        status = 'present' if r > 0.075 else ('absent' if r > 0.02 else 'cancelled')
        log[f"{d.isoformat()}_{c['id']}"] = {'status': status, 'isManual': True}
    d += timedelta(days=1)

def task(code, title, due, priority='medium', status='pending', desc=''):
    by_code[code]['requirements'].append({
        'id': gid('tk'), 'title': title, 'description': desc,
        'dueDate': iso_local(due) if due else None, 'priority': priority, 'status': status,
        'linkedComponentId': None, 'checklist': [],
    })

D = lambda n: TODAY + timedelta(days=n)
task('CHEM 16', 'Lab report: Acid-base titration', D(-1), 'high')
task('CMSC 12', 'Machine Problem 3: Linked lists', D(0), 'high', desc='Submit via the class portal before midnight.')
task('MATH 22', 'Problem Set 9: Series', D(1), 'medium')
task('PHYS 71', 'Long Exam 3 reviewer', D(2), 'high')
task('GE PCOM', 'Reflection essay draft', D(3), 'medium')
task('PHYS 71', 'Problem Set 6: Rotational motion', D(19), 'low')
task('CMSC 12', 'Final project proposal', D(22), 'high')
task('CHEM 16', 'Pre-lab quiz 8', D(20), 'medium')
task('MATH 22', 'Read Chapter 11', None, 'low')
task('CHEM 16', 'Pre-lab quiz 7', D(-7), 'medium', 'submitted')
task('MATH 22', 'Problem Set 8: Integration', D(-6), 'medium', 'submitted')
task('GE PCOM', 'Speech outline', D(-4), 'medium', 'submitted')
task('CMSC 12', 'Machine Problem 2', D(-9), 'high', 'submitted')

milestones = [
    {'id': gid('ms'), 'title': 'CS Society Christmas party', 'date': D(1).isoformat(), 'type': 'org_event', 'note': 'ICS Lobby, 5 PM'},
    {'id': gid('ms'), 'title': 'Last day to drop subjects', 'date': D(2).isoformat(), 'type': 'drop_deadline'},
    {'id': gid('ms'), 'title': 'Christmas break begins', 'date': D(4).isoformat(), 'type': 'holiday'},
    {'id': gid('ms'), 'title': 'Classes resume', 'date': date(2027, 1, 4).isoformat(), 'type': 'custom'},
    {'id': gid('ms'), 'title': 'Final exams week', 'date': date(2027, 1, 11).isoformat(), 'type': 'finals'},
    {'id': gid('ms'), 'title': '2nd semester enrollment', 'date': date(2027, 1, 18).isoformat(), 'type': 'enrollment'},
]

ledger = {
    'settings': {'gradingSystem': '1_IS_BEST', 'ungradedScores': 'ignore'},
    'years': [{'id': YEAR_ID, 'name': '2026 - 2027', 'semesters': [{
        'id': SEM_ID, 'name': '1st Semester',
        'startDate': TERM_START.isoformat(), 'endDate': TERM_END.isoformat(),
        'subjects': subjects, 'classes': classes, 'milestones': milestones, 'attendanceLog': log,
    }]}],
    'last_updated': int(time.time() * 1000),
}

base, out = sys.argv[1], sys.argv[2]
shutil.copyfile(base, out)
c = sqlite3.connect(out)
def put(k, v):
    c.execute('insert or replace into catalystLocalStorage(key,value) values(?,?)', (k, v))
put('grade_ledger_v2_data', json.dumps(ledger, separators=(',', ':')))
put('@selectedYear', YEAR_ID)
put('@selectedSemester', SEM_ID)
put('@getting_started_dismissed_v1', 'true')
put('@theme_preference_v1', 'light')
# Six subjects would trigger the guest backup banner; keep it out of the shots.
put('@backup_nudge_snoozed_v1', str(int(time.time() * 1000)))
c.commit()
print('keys', c.execute('select count(*) from catalystLocalStorage').fetchone()[0],
      '| subjects', len(subjects), '| classes', len(classes), '| attendance', len(log),
      '| tasks', sum(len(s['requirements']) for s in subjects), '| bytes', len(json.dumps(ledger)))
