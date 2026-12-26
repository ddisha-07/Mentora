import { mockCourses } from '../data/mockCourses';
import { adminApiRequest } from './apiClient';
import { uid } from '../utils';
import { getTopicTileTemplate, isTemplateThumbnail } from './courseGenerationEngine';

const STORAGE_KEY = 'mentora_admin_courses_v2';

function cacheCourses(courses: any[]) {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(courses));
    } catch {
      // ignore quota limits
    }
  }
}

export async function fetchCourses(): Promise<any[]> {
  if (typeof window === 'undefined') return [...mockCourses];
  try {
    const res = await adminApiRequest<{ data: any[] }>('/api/admin/courses');
    if (Array.isArray(res.data)) {
      cacheCourses(res.data);
      return res.data;
    }
  } catch (err) {
    console.warn('fetchCourses Firestore fallback warning:', err);
  }
  return [...mockCourses];
}

export async function getCourses(): Promise<any[]> {
  return fetchCourses();
}

export async function createCourse(courseDraft: any): Promise<any> {
  const courseId = courseDraft.id || uid('crs');
  const tileTemplate = getTopicTileTemplate({
    title: courseDraft.title,
    category: courseDraft.category,
    description: courseDraft.description,
  });
  const hasCustomThumbnail = Boolean(
    courseDraft.thumbnail?.trim() && !isTemplateThumbnail(courseDraft.thumbnail)
  );

  const newCourse = {
    id: courseId,
    status: courseDraft.status || 'Draft',
    enrolled: courseDraft.enrolled || 0,
    modules: courseDraft.modules || [],
    resources: courseDraft.resources || null,
    updatedAt: new Date().toISOString().slice(0, 10),
    coverColor: courseDraft.coverColor?.trim() || tileTemplate.accentColor,
    description: courseDraft.description?.trim() || tileTemplate.description,
    level: courseDraft.level || 'Beginner',
    duration: courseDraft.duration !== undefined ? courseDraft.duration : '',
    thumbnail: hasCustomThumbnail ? courseDraft.thumbnail.trim() : tileTemplate.thumbnail,
    hasCustomThumbnail,
    ...courseDraft,
  };

  if (!newCourse.thumbnail?.trim()) newCourse.thumbnail = tileTemplate.thumbnail;
  if (!newCourse.description?.trim()) newCourse.description = tileTemplate.description;
  if (!newCourse.coverColor?.trim()) newCourse.coverColor = tileTemplate.accentColor;

  const res = await adminApiRequest<{ data: any }>('/api/admin/courses', {
    method: 'POST',
    body: JSON.stringify(newCourse),
  });
  return res.data || newCourse;
}

export const addCourse = createCourse;

export async function updateCourse(id: string, patch: any): Promise<any> {
  const res = await adminApiRequest<{ data: any }>('/api/admin/courses', {
    method: 'PUT',
    body: JSON.stringify({
      id,
      ...patch,
      updatedAt: new Date().toISOString().slice(0, 10),
    }),
  });
  return res.data;
}

export async function deleteCourse(id: string): Promise<{ id: string }> {
  await adminApiRequest(`/api/admin/courses?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return { id };
}

export async function setCourseStatus(id: string, status: string): Promise<any> {
  return updateCourse(id, { status });
}

export async function addModule(courseId: string, moduleDraft: any): Promise<any> {
  const courses = await fetchCourses();
  const target = courses.find((c) => c.id === courseId);
  const newModule = { id: uid('mod'), lessons: [], subtopics: [], ...moduleDraft };
  await updateCourse(courseId, {
    modules: [...(target?.modules || []), newModule],
  });
  return newModule;
}

export async function deleteModule(courseId: string, moduleId: string): Promise<{ moduleId: string }> {
  const courses = await fetchCourses();
  const target = courses.find((c) => c.id === courseId);
  await updateCourse(courseId, {
    modules: (target?.modules || []).filter((m: any) => m.id !== moduleId),
  });
  return { moduleId };
}

export async function addLesson(courseId: string, moduleId: string, lessonDraft: any): Promise<any> {
  const courses = await fetchCourses();
  const target = courses.find((c) => c.id === courseId);
  const newLesson = {
    id: uid('les'),
    duration: '10 min',
    type: 'reading',
    summary: lessonDraft.summary || `Lesson on ${lessonDraft.title}`,
    sections: [
      {
        heading: 'Core Concepts',
        body: 'Practical guidelines and step-by-step concepts.',
      },
    ],
    keyTakeaways: [`Understand and apply ${lessonDraft.title}.`],
    ...lessonDraft,
  };

  await updateCourse(courseId, {
    modules: (target?.modules || []).map((m: any) =>
      m.id === moduleId
        ? {
            ...m,
            lessons: [...(m.lessons || []), newLesson],
            subtopics: [...(m.subtopics || []), newLesson],
          }
        : m
    ),
  });
  return newLesson;
}

export async function deleteLesson(
  courseId: string,
  moduleId: string,
  lessonId: string
): Promise<{ lessonId: string }> {
  const courses = await fetchCourses();
  const target = courses.find((c) => c.id === courseId);
  await updateCourse(courseId, {
    modules: (target?.modules || []).map((m: any) =>
      m.id === moduleId
        ? {
            ...m,
            lessons: (m.lessons || []).filter((l: any) => l.id !== lessonId),
            subtopics: (m.subtopics || []).filter((s: any) => s.id !== lessonId),
          }
        : m
    ),
  });
  return { lessonId };
}
