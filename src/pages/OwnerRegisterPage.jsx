import { useEffect, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import BrandLogo from '../components/BrandLogo.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import CustomSelect from '../components/CustomSelect.jsx';
import MapPinPicker from '../components/MapPinPicker.jsx';
import { formatAuthError, useAuth } from '../context/AuthContext.jsx';
import { PHILIPPINE_PROVINCES } from '../data/philippines.js';
import {
  beginOwnerRegistration,
  buildDefaultOpeningDays,
  clearPendingOwnerFarmDraft,
  endOwnerRegistration,
  ensureOwnerAccountRecord,
  saveOwnerFarm,
  savePendingOwnerFarmDraft,
  uploadVerificationDocument,
} from '../lib/owner.js';
import { parseCoordinates } from '../lib/catalog.js';
import { sanitizeErrorMessage, supabase } from '../lib/supabase.js';
import {
  formatFileSize,
  saveFarmVerificationMetadata,
  uploadFarmPhoto,
  validateDocumentFile,
  validateImageFile,
} from '../lib/storage.js';
import { resolveFarmPhoto } from '../lib/media.js';
import '../register.css';

export default function OwnerRegisterPage() {
  const navigate = useNavigate();
  const { signUp } = useAuth();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [farmName, setFarmName] = useState('');
  const [farmAddress, setFarmAddress] = useState('');
  const [farmCity, setFarmCity] = useState('');
  const [farmProvince, setFarmProvince] = useState('Batangas');
  const [farmPin, setFarmPin] = useState('');
  const [farmIntro, setFarmIntro] = useState('');

  const [farmPhotoFile, setFarmPhotoFile] = useState(null);
  const [farmPhotoPreview, setFarmPhotoPreview] = useState('');
  const [businessPermitFile, setBusinessPermitFile] = useState(null);
  const [businessPermitPreview, setBusinessPermitPreview] = useState('');
  const [ownerIdFile, setOwnerIdFile] = useState(null);
  const [ownerIdPreview, setOwnerIdPreview] = useState('');

  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      if (farmPhotoPreview) URL.revokeObjectURL(farmPhotoPreview);
    };
  }, [farmPhotoPreview]);

  useEffect(() => {
    return () => {
      if (businessPermitPreview) URL.revokeObjectURL(businessPermitPreview);
    };
  }, [businessPermitPreview]);

  useEffect(() => {
    return () => {
      if (ownerIdPreview) URL.revokeObjectURL(ownerIdPreview);
    };
  }, [ownerIdPreview]);

  function handleFarmPhotoChange(event) {
    const file = event.target.files?.[0] || null;
    setError('');
    if (!file) {
      setFarmPhotoFile(null);
      setFarmPhotoPreview('');
      return;
    }

    const check = validateImageFile(file);
    if (!check.valid) {
      setError(check.error);
      event.target.value = '';
      return;
    }

    setFarmPhotoFile(file);
    setFarmPhotoPreview(URL.createObjectURL(file));
  }

  function handleDocumentChange(kind, event) {
    const file = event.target.files?.[0] || null;
    setError('');
    if (!file) {
      if (kind === 'permit') {
        setBusinessPermitFile(null);
        setBusinessPermitPreview('');
      } else {
        setOwnerIdFile(null);
        setOwnerIdPreview('');
      }
      return;
    }

    const check = validateDocumentFile(file);
    if (!check.valid) {
      setError(check.error);
      event.target.value = '';
      return;
    }

    const isImage = file.type.startsWith('image/');
    const previewUrl = isImage ? URL.createObjectURL(file) : '';
    if (kind === 'permit') {
      setBusinessPermitFile(file);
      setBusinessPermitPreview(previewUrl);
    } else {
      setOwnerIdFile(file);
      setOwnerIdPreview(previewUrl);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submittingRef.current || submitting) {
      return;
    }
    submittingRef.current = true;
    let registrationStarted = false;
    let completed = false;

    try {
      setError('');
      setUploadStatus('');

      if (password.length < 12) {
        setError('Password must be at least 12 characters long.');
        return;
      }

      if (password !== confirmPassword) {
        setError('Passwords do not match. Please re-enter your password.');
        return;
      }

      if (!farmPin.trim()) {
        setError('Please drop your farm map pin on the map or enter coordinates.');
        return;
      }

      if (!farmPhotoFile) {
        setError('Please upload a farm cover photo (JPG, PNG, or WebP, max 5 MB).');
        return;
      }

      const photoCheck = validateImageFile(farmPhotoFile);
      if (!photoCheck.valid) {
        setError(photoCheck.error);
        return;
      }

      if (!businessPermitFile || !ownerIdFile) {
        setError('Please upload both your business permit and owner identification document.');
        return;
      }

      const permitCheck = validateDocumentFile(businessPermitFile);
      if (!permitCheck.valid) {
        setError(permitCheck.error);
        return;
      }

      const idCheck = validateDocumentFile(ownerIdFile);
      if (!idCheck.valid) {
        setError(idCheck.error);
        return;
      }

      const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
      const normalizedProvince = PHILIPPINE_PROVINCES.find(
        (item) => item.toLowerCase() === String(farmProvince || '').trim().toLowerCase()
      );
      if (!normalizedProvince) {
        setError('Please select a valid Philippine province for your farm.');
        return;
      }
      const { latitude, longitude } = parseCoordinates(farmPin.trim(), normalizedProvince);
      const farmDraftPayload = {
        name: farmName.trim(),
        intro:
          farmIntro.trim() ||
          `${farmName.trim()} in ${farmCity.trim()}, ${normalizedProvince}`,
        city: farmCity.trim(),
        province: normalizedProvince,
        address: farmAddress.trim(),
        pin: farmPin.trim(),
        mainPhotoUrl: resolveFarmPhoto({ name: farmName.trim() }),
      };

      savePendingOwnerFarmDraft(email, farmDraftPayload);

      beginOwnerRegistration();
      registrationStarted = true;
      setSubmitting(true);
      setUploadStatus('Creating your owner account…');
      const signUpResult = await signUp({
        firstName,
        lastName,
        email,
        phone,
        password,
        role: 'owner',
        skipFarmSync: true,
        metadata: {
          full_name: fullName,
          farm_name: farmDraftPayload.name,
          city: farmDraftPayload.city,
          farm_city: farmDraftPayload.city,
          province: farmDraftPayload.province,
          farm_province: farmDraftPayload.province,
          address: farmDraftPayload.address,
          farm_address: farmDraftPayload.address,
          tagline: farmDraftPayload.intro,
          description: farmDraftPayload.intro,
          farm_intro: farmDraftPayload.intro,
          farm_pin: farmDraftPayload.pin,
          farm_photo_url: farmDraftPayload.mainPhotoUrl,
          latitude,
          longitude,
        },
      });

      let authData = signUpResult.data;
      let needsEmailConfirmation = signUpResult.needsEmailConfirmation;
      const signUpError = signUpResult.error;

      if (signUpError) {
        const msg = String(signUpError.message || '').toLowerCase();
        const alreadyExists =
          msg.includes('already registered') ||
          msg.includes('already exists') ||
          signUpError.status === 422;

        if (alreadyExists) {
          setUploadStatus('Resuming existing owner account…');
          const { data: signInData, error: signInError } =
            await supabase.auth.signInWithPassword({
              email: email.trim(),
              password,
            });

          if (signInError || !signInData?.user?.id) {
            setError(formatAuthError(signUpError));
            setUploadStatus('');
            return;
          }

          const { data: existingAccount } = await supabase
            .from('accounts')
            .select('role')
            .eq('id', signInData.user.id)
            .maybeSingle();

          if (existingAccount?.role && existingAccount.role !== 'owner') {
            await supabase.auth.signOut();
            setError('This email belongs to an existing non-owner account.');
            setUploadStatus('');
            return;
          }

          authData = signInData;
          needsEmailConfirmation = false;
        } else {
          setError(formatAuthError(signUpError));
          setUploadStatus('');
          return;
        }
      }

      const userId = authData?.user?.id || null;
      let activeSession = authData?.session || null;
      if (!activeSession && userId) {
        const { data: sessionData } = await supabase.auth.getSession();
        activeSession = sessionData?.session || null;
      }
      const hasSession = Boolean(activeSession && userId);
      let uploadWarning = '';
      let uploadedDocs = [];

      if (hasSession) {
        setUploadStatus('Preparing your owner profile…');
        const { error: accountSyncError } = await ensureOwnerAccountRecord({
          userId,
          email: email.trim(),
          firstName,
          lastName,
          phone,
        });

        if (accountSyncError) {
          setError(
            sanitizeErrorMessage(
              accountSyncError,
              'Account created, but setting up your owner profile failed. Please try again.'
            )
          );
          setUploadStatus('');
          return;
        }

        let mainPhotoUrl = farmDraftPayload.mainPhotoUrl;

        if (farmPhotoFile) {
          setUploadStatus('Uploading farm cover photo…');
          const { data: photoData, error: photoError } = await uploadFarmPhoto(
            farmPhotoFile,
            userId,
            'farm-cover'
          );
          if (photoError) {
            setError(
              sanitizeErrorMessage(
                photoError,
                'Account created, but farm photo upload failed. Please try again.'
              )
            );
            setUploadStatus('');
            return;
          }
          mainPhotoUrl = photoData?.publicUrl || mainPhotoUrl;
        }

        setUploadStatus('Uploading verification documents…');
        const permitRes = await uploadVerificationDocument({
          file: businessPermitFile,
          farmId: null,
          ownerId: userId,
          docType: 'business-permit',
        });
        if (permitRes.error) {
          setError(
            sanitizeErrorMessage(
              permitRes.error,
              'Account created, but business permit upload failed. Please try again.'
            )
          );
          setUploadStatus('');
          return;
        }

        const idRes = await uploadVerificationDocument({
          file: ownerIdFile,
          farmId: null,
          ownerId: userId,
          docType: 'owner-id',
        });
        if (idRes.error) {
          setError(
            sanitizeErrorMessage(
              idRes.error,
              'Account created, but owner ID upload failed. Please try again.'
            )
          );
          setUploadStatus('');
          return;
        }

        uploadedDocs = [permitRes.data, idRes.data].filter(Boolean);
        savePendingOwnerFarmDraft(email, {
          ...farmDraftPayload,
          mainPhotoUrl,
        });

        setUploadStatus('Saving your farm listing and attaching documents…');
        const { data: existingFarm } = await supabase
          .from('farms')
          .select('id')
          .eq('owner_id', userId)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

        let farmId = existingFarm?.id || null;
        const { data: savedFarmData, error: farmSaveError } = await saveOwnerFarm(
          userId,
          {
            ...(farmId ? { id: farmId } : {}),
            ...farmDraftPayload,
            mainPhotoUrl,
            verificationDocuments: uploadedDocs,
          },
          farmId ? null : buildDefaultOpeningDays([])
        );

        if (savedFarmData?.farm?.id) {
          farmId = savedFarmData.farm.id;
        } else if (!farmId) {
          const { data: recheckFarm } = await supabase
            .from('farms')
            .select('id')
            .eq('owner_id', userId)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();

          if (recheckFarm?.id) {
            farmId = recheckFarm.id;
            const { error: updateRecheckError } = await saveOwnerFarm(
              userId,
              {
                id: farmId,
                ...farmDraftPayload,
                mainPhotoUrl,
                verificationDocuments: uploadedDocs,
              },
              null
            );
            if (updateRecheckError) {
              setError(
                sanitizeErrorMessage(
                  updateRecheckError,
                  'Verification documents were uploaded, but updating your farm listing failed. Please try again.'
                )
              );
              setUploadStatus('');
              return;
            }
          } else {
            const { data: syncedFarmId, error: rpcError } = await supabase.rpc(
              'sync_owner_farm_from_auth',
              { target_owner_id: userId }
            );
            if (!rpcError && syncedFarmId) {
              farmId = syncedFarmId;
              const { error: fallbackUpdateError } = await saveOwnerFarm(
                userId,
                {
                  id: farmId,
                  ...farmDraftPayload,
                  mainPhotoUrl,
                  verificationDocuments: uploadedDocs,
                },
                null
              );
              if (fallbackUpdateError) {
                console.warn(
                  '[OwnerRegister] Farm metadata update after RPC sync failed:',
                  fallbackUpdateError.message
                );
              }
            } else {
              setError(
                sanitizeErrorMessage(
                  farmSaveError || rpcError,
                  'Verification documents were uploaded, but creating your farm listing failed. Please try again.'
                )
              );
              setUploadStatus('');
              return;
            }
          }
        } else {
          setError(
            sanitizeErrorMessage(
              farmSaveError,
              'Verification documents were uploaded, but updating your farm listing failed. Please try again.'
            )
          );
          setUploadStatus('');
          return;
        }

        if (farmId && uploadedDocs.length > 0) {
          const { error: metaError } = await saveFarmVerificationMetadata(farmId, uploadedDocs, {
            ownerId: userId,
            merge: true,
          });
          if (metaError) {
            setError(
              sanitizeErrorMessage(
                metaError,
                'Farm listing saved, but attaching verification document metadata failed. Please try again.'
              )
            );
            setUploadStatus('');
            return;
          }
        }

        clearPendingOwnerFarmDraft(email);
      } else if (needsEmailConfirmation) {
        uploadWarning =
          'Confirm your email to complete photo and verification document uploads. Your farm listing details have been saved for review.';
      }

      completed = true;
      setUploadStatus('');
      navigate('/pending', {
        replace: true,
        state: {
          submitted: {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: email.trim(),
            farmName: farmName.trim(),
            farmCity: farmCity.trim(),
            farmProvince: normalizedProvince,
            uploadedDocuments: hasSession
              ? uploadedDocs.map((doc) => doc.name || '').filter(Boolean)
              : [],
            uploadWarning,
          },
          needsEmailConfirmation,
        },
      });
    } catch (unexpectedError) {
      setError(
        sanitizeErrorMessage(
          unexpectedError,
          'Registration could not be completed. Please try again.'
        )
      );
      setUploadStatus('');
    } finally {
      if (registrationStarted) {
        endOwnerRegistration();
      }
      if (!completed) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  }

  return (
    <Layout>
      <div className="reg-shell">
        <div className="reg-split">
          <aside className="reg-story">
            <img
              className="reg-story__photo"
              src="/images/story/farm-landscape.jpg"
              alt=""
              aria-hidden="true"
            />
            <span className="reg-badge">Good days grow here</span>
            <div className="reg-story__body">
              <p className="reg-story__eyebrow">Real farms · Real connections</p>
              <h2 className="reg-story__heading">
                Discover &amp; manage local farm visits.
              </h2>
              <p className="reg-story__text">
                Connect directly with verified farms and manage your bookings in one place.
              </p>
            </div>
          </aside>

          <section className="reg-panel">
            <BrandLogo size="sm" showTagline className="auth-brand" />
            <p className="reg-panel__eyebrow">Farm owner registration</p>
            <h1 className="reg-panel__heading">Register your farm</h1>
            <p className="reg-panel__text">
              Create an owner account and submit your farm documents for verification.
            </p>

            <div className="reg-role-cards">
              <Link className="reg-role-card" to="/register/tourist">
                Tourist →
              </Link>
              <button type="button" className="reg-role-card is-selected" aria-pressed="true">
                Farm owner · Selected
              </button>
            </div>

            {error && (
              <div className="auth-alert auth-alert--error" role="alert">
                <span>{error}</span>
              </div>
            )}

            <form className="reg-form" onSubmit={handleSubmit}>
              <h2 className="reg-section-title">01 · Your account</h2>
              <div className="reg-row">
                <div className="reg-field">
                  <label htmlFor="owner-first">First name</label>
                  <input
                    id="owner-first"
                    type="text"
                    placeholder="Your first name"
                    autoComplete="given-name"
                    value={firstName}
                    onChange={(event) => setFirstName(event.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
                <div className="reg-field">
                  <label htmlFor="owner-last">Last name</label>
                  <input
                    id="owner-last"
                    type="text"
                    placeholder="Your last name"
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(event) => setLastName(event.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </div>
              <div className="reg-field">
                <label htmlFor="owner-email">Email address</label>
                <input
                  id="owner-email"
                  type="email"
                  placeholder="owner@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
              <div className="reg-field">
                <label htmlFor="owner-phone">Mobile number</label>
                <input
                  id="owner-phone"
                  type="tel"
                  placeholder="+63"
                  autoComplete="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
              <div className="reg-row">
                <div className="reg-field">
                  <label htmlFor="owner-password">Password</label>
                  <PasswordInput
                    id="owner-password"
                    placeholder="Create a password"
                    autoComplete="new-password"
                    minLength={12}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
                <div className="reg-field">
                  <label htmlFor="owner-confirm">Confirm password</label>
                  <PasswordInput
                    id="owner-confirm"
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    minLength={12}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </div>
              <p className="reg-hint">Use at least 12 characters. Passwords are never shown to administrators.</p>

              <h2 className="reg-section-title">02 · Your farm</h2>
              <div className="reg-field">
                <label htmlFor="farm-name">Farm name</label>
                <input
                  id="farm-name"
                  type="text"
                  placeholder="Your farm's public name"
                  value={farmName}
                  onChange={(event) => setFarmName(event.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
              <div className="reg-field">
                <label htmlFor="farm-address">Farm address</label>
                <input
                  id="farm-address"
                  type="text"
                  placeholder="Street / barangay and farm entrance"
                  value={farmAddress}
                  onChange={(event) => setFarmAddress(event.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
              <div className="reg-row">
                <div className="reg-field">
                  <label htmlFor="farm-city">City / municipality</label>
                  <input
                    id="farm-city"
                    type="text"
                    placeholder="City or municipality"
                    value={farmCity}
                    onChange={(event) => setFarmCity(event.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
                <div className="reg-field">
                  <label htmlFor="farm-province">Province</label>
                  <CustomSelect
                    id="farm-province"
                    name="province"
                    value={farmProvince}
                    options={PHILIPPINE_PROVINCES.map((province) => ({
                      value: province,
                      label: province,
                    }))}
                    onChange={setFarmProvince}
                    disabled={submitting}
                    searchable
                    searchPlaceholder="Search province..."
                    ariaLabel="Province"
                  />
                </div>
              </div>
              <div className="reg-field">
                <label htmlFor="farm-pin">
                  Farm map pin <span className="reg-required" aria-hidden="true">*</span>
                </label>
                <input
                  id="farm-pin"
                  type="text"
                  placeholder="e.g., 13.9411° N, 121.1639° E"
                  value={farmPin}
                  onChange={(event) => setFarmPin(event.target.value)}
                  disabled={submitting}
                  required
                />
                <MapPinPicker
                  value={farmPin}
                  province={farmProvince}
                  onChange={setFarmPin}
                  disabled={submitting}
                />
              </div>
              <div className="reg-field">
                <label htmlFor="farm-intro">Farm introduction</label>
                <input
                  id="farm-intro"
                  type="text"
                  placeholder="What do you grow, and what can guests experience?"
                  value={farmIntro}
                  onChange={(event) => setFarmIntro(event.target.value)}
                  disabled={submitting}
                />
              </div>

              <div className="reg-doc">
                <strong>
                  Farm cover photo <span className="reg-required" aria-hidden="true">*</span>
                </strong>
                {farmPhotoPreview && (
                  <img
                    className="reg-upload-preview"
                    src={farmPhotoPreview}
                    alt="Selected farm cover preview"
                  />
                )}
                <label className="reg-doc__pick" htmlFor="farm-cover-photo">
                  {farmPhotoFile ? 'Change cover photo →' : 'Upload farm photo →'}
                  <input
                    id="farm-cover-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    onChange={handleFarmPhotoChange}
                    disabled={submitting}
                    aria-required="true"
                  />
                </label>
                <span>
                  {farmPhotoFile
                    ? `${farmPhotoFile.name} · ${formatFileSize(farmPhotoFile.size)}`
                    : 'Required · JPG, PNG or WebP · max 5 MB'}
                </span>
              </div>

              <h2 className="reg-section-title">03 · Verification documents</h2>
              <div className="reg-row">
                <div className="reg-doc">
                  <strong>Business permit</strong>
                  {businessPermitPreview && (
                    <img
                      className="reg-upload-preview"
                      src={businessPermitPreview}
                      alt="Business permit preview"
                    />
                  )}
                  <label className="reg-doc__pick" htmlFor="doc-business-permit">
                    {businessPermitFile ? 'Change document →' : 'Choose a document →'}
                    <input
                      id="doc-business-permit"
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                      onChange={(event) => handleDocumentChange('permit', event)}
                      disabled={submitting}
                    />
                  </label>
                  <span>
                    {businessPermitFile
                      ? `${businessPermitFile.name} · ${formatFileSize(businessPermitFile.size)}`
                      : 'PDF, JPG, PNG or WebP · max 10 MB'}
                  </span>
                </div>
                <div className="reg-doc">
                  <strong>Owner identification</strong>
                  {ownerIdPreview && (
                    <img
                      className="reg-upload-preview"
                      src={ownerIdPreview}
                      alt="Owner identification preview"
                    />
                  )}
                  <label className="reg-doc__pick" htmlFor="doc-owner-id">
                    {ownerIdFile ? 'Change document →' : 'Choose a document →'}
                    <input
                      id="doc-owner-id"
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                      onChange={(event) => handleDocumentChange('id', event)}
                      disabled={submitting}
                    />
                  </label>
                  <span>
                    {ownerIdFile
                      ? `${ownerIdFile.name} · ${formatFileSize(ownerIdFile.size)}`
                      : 'PDF, JPG, PNG or WebP · max 10 MB'}
                  </span>
                </div>
              </div>
              <p className="reg-hint">
                Verification documents are visible only to authorized administrators, never on your public farm page.
              </p>

              <label className="reg-check">
                <input type="checkbox" disabled={submitting} required />
                <span>I confirm that I am authorized to register this farm and that the information is accurate.</span>
              </label>
              <label className="reg-check">
                <input type="checkbox" disabled={submitting} required />
                <span>
                  I agree to the <Link to="/terms">Terms of service</Link> and <Link to="/privacy">Privacy policy</Link>.
                </span>
              </label>

              <div className="reg-review">
                <strong>Review comes before publication.</strong>
                <p>
                  An administrator reviews the farm details and documents. Only approved farms can publish experiences and
                  accept bookings.
                </p>
              </div>

              <button className="reg-button reg-button--primary" type="submit" disabled={submitting}>
                {submitting ? uploadStatus || 'Creating owner account…' : 'Create owner account & submit farm →'}
              </button>
              <Link className="reg-button reg-button--ghost" to="/login">
                Already registered? Log in
              </Link>
            </form>

            <p className="reg-note">You'll receive the decision and any requested changes by email.</p>
          </section>
        </div>
      </div>
    </Layout>
  );
}
