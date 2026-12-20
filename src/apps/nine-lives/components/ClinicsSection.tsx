import { useState } from 'react';

import { Button, Pagination } from '@moondreamsdev/dreamer-ui/components';
import { shallowEqual } from 'react-redux';

import { useAppDispatch, useAppSelector } from '@/store';
import {
  createDoctor,
  deleteDoctor,
  updateDoctor,
} from '../store/actions/doctorsActions';
import {
  createVetClinic,
  deleteVetClinic,
  updateVetClinic,
} from '../store/actions/vetClinicsActions';
import {
  selectClinicsByHousehold,
  selectDoctorsByHousehold,
} from '../store/selectors';
import { usePagination } from '../utils/usePagination';
import DetailsDisclosure from './DetailsDisclosure';
import DoctorFormModal from './DoctorFormModal';
import VetClinicRow from './VetClinicRow';
import VetClinicFormModal from './VetClinicFormModal';

const PAGE_SIZE = 3;

interface ClinicsSectionProps {
  householdId: string;
}

function ClinicsSection({ householdId }: ClinicsSectionProps) {
  const dispatch = useAppDispatch();
  const clinics = useAppSelector(selectClinicsByHousehold(householdId), shallowEqual);
  const doctors = useAppSelector(selectDoctorsByHousehold(householdId), shallowEqual);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showClinicForm, setShowClinicForm] = useState(false);
  const [editingClinicId, setEditingClinicId] = useState<string | null>(null);
  const [doctorModalClinicId, setDoctorModalClinicId] = useState<string | null>(
    null,
  );
  const [editingDoctorId, setEditingDoctorId] = useState<string | null>(null);
  const [clinicFormCount, setClinicFormCount] = useState(0);
  const [doctorFormCount, setDoctorFormCount] = useState(0);

  const editingClinic =
    clinics.find((clinic) => clinic.id === editingClinicId) ?? null;
  const editingDoctor =
    doctors.find((doctor) => doctor.id === editingDoctorId) ?? null;
  const doctorModalClinic =
    clinics.find((clinic) => clinic.id === doctorModalClinicId) ?? null;
  const doctorFormClinic = editingDoctor
    ? (clinics.find((clinic) => clinic.id === editingDoctor.clinicId) ?? null)
    : doctorModalClinic;

  const { page, pageCount, setPage, pagedItems, shouldPaginate } = usePagination(clinics, PAGE_SIZE);

  const handleCreateClinic = async (clinic: {
    name: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    isEmergency24Hour?: boolean | null;
    notes?: string | null;
  }) => {
    setIsSubmitting(true);

    try {
      await dispatch(createVetClinic({ householdId, clinic })).unwrap();
      setShowClinicForm(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateClinic = async (clinic: {
    name: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    isEmergency24Hour?: boolean | null;
    notes?: string | null;
  }) => {
    if (!editingClinicId) {
      return;
    }

    setIsSubmitting(true);

    try {
      await dispatch(
        updateVetClinic({
          householdId,
          vetClinicId: editingClinicId,
          changes: clinic,
        }),
      ).unwrap();
      setEditingClinicId(null);
      setShowClinicForm(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteClinic = async (clinicId: string) => {
    setIsSubmitting(true);

    try {
      await dispatch(
        deleteVetClinic({ householdId, vetClinicId: clinicId }),
      ).unwrap();
      setEditingClinicId(null);
      setShowClinicForm(false);
      if (doctorModalClinicId === clinicId) {
        setDoctorModalClinicId(null);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateDoctor = async (doctor: {
    name: string;
    notes?: string | null;
  }) => {
    if (!doctorModalClinicId) {
      return;
    }

    setIsSubmitting(true);

    try {
      await dispatch(
        createDoctor({
          householdId,
          clinicId: doctorModalClinicId,
          name: doctor.name,
          notes: doctor.notes,
        }),
      ).unwrap();
      setDoctorModalClinicId(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateDoctor = async (doctor: {
    name: string;
    notes?: string | null;
  }) => {
    if (!editingDoctorId) {
      return;
    }

    setIsSubmitting(true);

    try {
      await dispatch(
        updateDoctor({
          householdId,
          doctorId: editingDoctorId,
          changes: {
            name: doctor.name,
            notes: doctor.notes ?? null,
          },
        }),
      ).unwrap();
      setEditingDoctorId(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteDoctor = async (doctorId: string) => {
    setIsSubmitting(true);

    try {
      await dispatch(deleteDoctor({ householdId, doctorId })).unwrap();
      setEditingDoctorId(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section>
      <DetailsDisclosure label='Vet clinics'>
        <div className='space-y-4'>
          <div className='flex items-center justify-between gap-2 pb-2'>
            <small className='text-muted-foreground text-sm'>
              Manage your vet clinics here.
            </small>
            <Button
              type='button'
              variant='primary'
              size='sm'
              onClick={() => {
                setClinicFormCount((count) => count + 1);
                setShowClinicForm(true);
              }}
            >
              <span className='hidden sm:inline'>Add clinic</span>
              <span className='sm:hidden'>Add</span>
            </Button>
          </div>

          {clinics.length === 0 && (
            <p className='text-muted-foreground text-sm'>
              No clinics added yet.
            </p>
          )}

          {clinics.length > 0 && (
            <div className='divide-border divide-y'>
              {pagedItems.map((clinic) => {
                const clinicDoctors = doctors.filter(
                  (doctor) => doctor.clinicId === clinic.id,
                );

                return (
                  <VetClinicRow
                    key={clinic.id}
                    clinic={clinic}
                    doctors={clinicDoctors}
                    onEditClinic={(clinicId) => {
                      setClinicFormCount((count) => count + 1);
                      setEditingClinicId(clinicId);
                    }}
                    onAddDoctor={(clinicId) => {
                      setDoctorFormCount((count) => count + 1);
                      setDoctorModalClinicId(clinicId);
                    }}
                    onDeleteClinic={async (clinicId) => {
                      await handleDeleteClinic(clinicId);
                    }}
                    onEditDoctor={(doctorId) => {
                      setDoctorFormCount((count) => count + 1);
                      setEditingDoctorId(doctorId);
                    }}
                  />
                );
              })}
            </div>
          )}

          {shouldPaginate && (
            <div className='flex justify-center'>
              <Pagination page={page} pageCount={pageCount} onPageChange={setPage} size='sm' showFirstLast={pageCount >= 5} />
            </div>
          )}
        </div>
      </DetailsDisclosure>

      <VetClinicFormModal
        key={clinicFormCount}
        isOpen={showClinicForm || Boolean(editingClinic)}
        initialClinic={editingClinic ?? undefined}
        isSubmitting={isSubmitting}
        onSubmit={editingClinic ? handleUpdateClinic : handleCreateClinic}
        onDelete={
          editingClinic ? () => handleDeleteClinic(editingClinic.id) : undefined
        }
        onClose={() => {
          setShowClinicForm(false);
          setEditingClinicId(null);
        }}
      />

      <DoctorFormModal
        key={doctorFormCount}
        isOpen={Boolean(doctorModalClinic) || Boolean(editingDoctor)}
        clinicName={doctorFormClinic?.name ?? ''}
        initialDoctor={editingDoctor ?? undefined}
        isSubmitting={isSubmitting}
        onSubmit={editingDoctor ? handleUpdateDoctor : handleCreateDoctor}
        onDelete={
          editingDoctor ? () => handleDeleteDoctor(editingDoctor.id) : undefined
        }
        onClose={() => {
          setDoctorModalClinicId(null);
          setEditingDoctorId(null);
        }}
      />
    </section>
  );
}

export default ClinicsSection;
