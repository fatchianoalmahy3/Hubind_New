export {
  directFetchDudiList,
  directLookupStudentByNis,
  directSearchCertificateVerification,
  directSubmitApplication,
  directVerifyDigitalRaport,
} from './portalStudentFallback';

export {
  directSaveDudiContactVerification,
  directFetchPetugasList,
  directVerifyPetugasPin,
  directFetchPetugasDudi,
  directFetchDudiStudents,
} from './portalTeacherQueryFallback';

export {
  directSubmitMonitoring,
  directSubmitMonitoringBatch,
  directSubmitDeliveryValidation,
  directUpdateMonitoringGrades,
} from './portalMonitoringFallback';
